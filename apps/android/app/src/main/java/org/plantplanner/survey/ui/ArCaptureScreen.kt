package org.plantplanner.survey.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.view.MotionEvent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.google.ar.core.Anchor
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.HitResult
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARSceneView
import io.github.sceneview.math.Position
import io.github.sceneview.rememberEngine
import io.github.sceneview.rememberMaterialLoader
import org.plantplanner.survey.model.ArCapture
import org.plantplanner.survey.model.ArFrame
import org.plantplanner.survey.model.Asset
import org.plantplanner.survey.model.AssetCatalog
import org.plantplanner.survey.model.AssetCategory
import org.plantplanner.survey.model.EditHistory
import org.plantplanner.survey.model.PlacedObject
import org.plantplanner.survey.model.PlacedObjects
import org.plantplanner.survey.model.Site
import org.plantplanner.survey.model.SurveyException
import org.plantplanner.survey.model.SurveyPoint
import org.plantplanner.survey.model.undoCancelsMove
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.hypot

/** How far the second alignment tap must be from the origin tap, in metres, so the heading is well defined. */
private const val MIN_ALIGN_SPAN_M = 0.2

/** What undo and redo go back to: the survey points, the placed objects, and the frame they are measured in. */
private data class ArEdit(val points: List<SurveyPoint>, val placed: List<PlacedObject>, val frame: ArFrame?)

private fun hasCameraPermission(context: Context): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun Anchor.release() {
    try {
        detach()
    } catch (_: Exception) {
        // The anchor is already gone, for example after the session ended. Nothing to release.
    }
}

/** An anchor on the floor where [hit] was, or a message the person can act on. */
private fun HitResult.anchorOrThrow(): Anchor = try {
    createAnchor()
} catch (_: Exception) {
    throw SurveyException("Could not anchor there. Tap that spot again once the camera has settled.")
}

/** An anchor at a world point, for objects put back in view after a site is reopened. Null when AR cannot anchor it. */
private fun Session.anchorAt(p: ArCapture.WorldPoint): Anchor? = try {
    createAnchor(Pose(floatArrayOf(p.x.toFloat(), p.y.toFloat(), p.z.toFloat()), floatArrayOf(0f, 0f, 0f, 1f)))
} catch (_: Exception) {
    null
}

private fun newObjectId(): String = "o" + UUID.randomUUID().toString().take(8)

private fun startMessage(site: Site, cameraGranted: Boolean): String = when {
    !cameraGranted -> "AR capture needs the camera to see the floor. Allow it to start."
    site.points.isEmpty() -> "Move the phone slowly over the floor until it shows dots. Tap the floor to place the origin, then tap again for each next point."
    else -> "This site was surveyed earlier. Tap its origin on the floor, then its second point, to line the saved points and objects up with the room."
}

/**
 * Places survey points and assets by tapping the floor in AR.
 *
 * A new site starts with the origin tap. A saved site is lined up again by two taps, its origin and
 * its second point, so the saved points and objects return to where they were. Tapping a planting
 * surface with a plant puts it in the pot or bed. An object can be selected, turned, moved or removed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArCaptureScreen(site: Site, onSave: (Site) -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val engine = rememberEngine()
    val materials = rememberMaterialLoader(engine)
    val colors = remember(materials) { ColorMaterials(materials) }

    val latestFrame = remember { AtomicReference<Frame?>(null) }
    val latestSession = remember { AtomicReference<Session?>(null) }

    var cameraGranted by remember { mutableStateOf(hasCameraPermission(context)) }
    var cameraBlocked by remember { mutableStateOf(false) }
    // The session's frame: the origin's world point and the heading. Lost when the screen closes.
    var frame by remember(site.id) { mutableStateOf<ArFrame?>(null) }
    // The first alignment tap of a saved site, waiting for the second.
    var pendingOrigin by remember(site.id) { mutableStateOf<ArCapture.WorldPoint?>(null) }
    val anchors = remember(site.id) { mutableStateMapOf<String, Anchor>() }
    val revisions = remember(site.id) { mutableStateMapOf<String, Int>() }
    var armed by remember(site.id) { mutableStateOf<Asset?>(null) }
    var selectedId by remember(site.id) { mutableStateOf<String?>(null) }
    var movingId by remember(site.id) { mutableStateOf<String?>(null) }
    var showAssets by remember(site.id) { mutableStateOf(false) }
    var message by remember(site.id) { mutableStateOf(startMessage(site, cameraGranted)) }
    // Undo and redo for every change to the points and objects. Cleared when alignment sets the frame.
    val history = remember(site.id) { EditHistory<ArEdit>() }
    var canUndo by remember(site.id) { mutableStateOf(false) }
    var canRedo by remember(site.id) { mutableStateOf(false) }
    var settings by remember { mutableStateOf(ArSettingsStore.load(context)) }
    var showSettings by remember(site.id) { mutableStateOf(false) }

    val siteNow = rememberUpdatedState(site)

    DisposableEffect(site.id) {
        onDispose {
            anchors.values.toList().forEach { it.release() }
            anchors.clear()
        }
    }

    val requestCamera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        cameraGranted = granted
        // After a refusal, Android stops asking once the person has said no twice. Then the only route is the settings screen.
        cameraBlocked = !granted && activity?.shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) == false
        message = when {
            granted -> "Camera on. Move the phone slowly over the floor until it shows dots."
            cameraBlocked -> "Camera permission is off for this app. Open its settings to allow the camera."
            else -> "Camera permission was refused. Tap Allow camera to ask again."
        }
    }

    fun openAppSettings() {
        context.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    /** Puts every object that stands on the ground back in view at its saved place in [f]. */
    fun rebuildAnchors(current: Site, f: ArFrame, session: Session) {
        anchors.values.toList().forEach { it.release() }
        anchors.clear()
        current.placed.filter { it.parentId == null }.forEach { obj ->
            val world = f.toWorld(obj.eastM, obj.northM, obj.upM)
            val anchor = session.anchorAt(world) ?: return@forEach
            anchors[obj.id] = anchor
            revisions[obj.id] = (revisions[obj.id] ?: 0) + 1
        }
    }

    fun refreshHistory() {
        canUndo = history.canUndo
        canRedo = history.canRedo
    }

    /** Remembers the state before an edit, so the edit can be undone. Call it before the edit is saved. */
    fun recordEdit(label: String, current: Site) {
        history.record(label, ArEdit(current.points, current.placed, frame))
        refreshHistory()
    }

    /**
     * Keeps one AR anchor per object on the ground, at its place in [after]. An object that did not
     * move keeps its anchor. Objects inside a pot or bed have no anchor of their own.
     */
    fun reconcileAnchors(before: List<PlacedObject>, after: List<PlacedObject>, f: ArFrame?, session: Session?) {
        val ground = after.filter { it.parentId == null }
        val groundIds = ground.map { it.id }.toSet()
        anchors.keys.filter { it !in groundIds }.forEach { id ->
            anchors.remove(id)?.release()
            revisions.remove(id)
        }
        ground.forEach { obj ->
            val old = before.firstOrNull { it.id == obj.id }
            val moved = old == null || old.parentId != null ||
                old.eastM != obj.eastM || old.northM != obj.northM || old.upM != obj.upM
            if (!moved && anchors.containsKey(obj.id)) return@forEach
            if (f == null || session == null) return@forEach
            val anchor = session.anchorAt(f.toWorld(obj.eastM, obj.northM, obj.upM)) ?: return@forEach
            anchors.remove(obj.id)?.release()
            anchors[obj.id] = anchor
            revisions[obj.id] = (revisions[obj.id] ?: 0) + 1
        }
    }

    /** Makes [target] the current state: its points, its objects and its frame, with the anchors to match. */
    fun applyEdit(current: Site, target: ArEdit) {
        val frameChanged = frame != target.frame
        if (frameChanged) {
            anchors.values.toList().forEach { it.release() }
            anchors.clear()
            revisions.clear()
        }
        frame = target.frame
        reconcileAnchors(if (frameChanged) emptyList() else current.placed, target.placed, target.frame, latestSession.get())
        val stillThere = target.placed.map { it.id }.toSet()
        selectedId?.let { id -> if (id !in stillThere) selectedId = null }
        movingId?.let { id -> if (id !in stillThere) movingId = null }
        onSave(current.copy(points = target.points, placed = target.placed))
    }

    fun undoLast() {
        // A move that waits for its target is cancelled first, as its Cancel button does. The history is left alone.
        if (undoCancelsMove(movingId)) {
            movingId = null
            message = "Move cancelled."
            return
        }
        val current = siteNow.value
        val step = history.undo(ArEdit(current.points, current.placed, frame)) ?: return
        applyEdit(current, step.state)
        refreshHistory()
        message = "Undid: ${step.label}."
    }

    fun redoLast() {
        val current = siteNow.value
        val step = history.redo(ArEdit(current.points, current.placed, frame)) ?: return
        applyEdit(current, step.state)
        refreshHistory()
        message = "Redid: ${step.label}."
    }

    fun turnObject(current: Site, id: String, deltaDeg: Double) {
        val obj = current.placed.firstOrNull { it.id == id } ?: return
        val name = AssetCatalog.find(obj.assetId)?.name ?: "object"
        recordEdit("Turned $name", current)
        onSave(current.copy(placed = PlacedObjects.turn(current.placed, id, deltaDeg)))
        val way = if (deltaDeg >= 0) "right" else "left"
        message = "Turned $name $way ${abs(deltaDeg).toInt()}°."
    }

    fun removeObject(current: Site, id: String) {
        val obj = current.placed.firstOrNull { it.id == id } ?: return
        val name = AssetCatalog.find(obj.assetId)?.name ?: "object"
        recordEdit("Removed $name", current)
        PlacedObjects.descendantIds(current.placed, id).plus(id).forEach { gone ->
            anchors.remove(gone)?.release()
            revisions.remove(gone)
        }
        onSave(current.copy(placed = PlacedObjects.remove(current.placed, id)))
        selectedId = null
        message = "Removed $name."
    }

    fun startSurvey(current: Site, world: ArCapture.WorldPoint) {
        recordEdit("Started the survey", current)
        frame = ArFrame(world, 0.0)
        onSave(ArCapture.addPoint(current, ArCapture.SitePosition(0.0, 0.0, 0.0)))
        message = "Origin placed. Tap the next point on the floor."
    }

    fun alignWith(current: Site, world: ArCapture.WorldPoint) {
        val origin = pendingOrigin
        if (origin == null) {
            pendingOrigin = world
            val second = current.points.getOrNull(1)
            message = if (second == null) {
                "Origin set. Tap the floor again to finish; north will be this session's heading."
            } else {
                "Origin set. Now tap point 2 (${second.label}) on the floor."
            }
            return
        }
        if (hypot(world.x - origin.x, world.z - origin.z) < MIN_ALIGN_SPAN_M) {
            throw SurveyException("Point 2 is too close to the origin. Tap it at least 20 cm away.")
        }
        val second = current.points.getOrNull(1)
        val secondSite = second?.let { ArCapture.SitePosition(it.x, it.y, it.heightM ?: 0.0) }
        val aligned = ArFrame.aligned(origin, world, secondSite)
        val session = latestSession.get() ?: throw SurveyException("AR is not ready yet. Tap again in a moment.")
        pendingOrigin = null
        frame = aligned
        // Alignment sets the frame from outside the edits, so the steps before it cannot be undone safely.
        history.clear()
        refreshHistory()
        rebuildAnchors(current, aligned, session)
        message = if (second == null) {
            "Aligned to the origin. North is this session's heading, not a compass bearing."
        } else {
            "Aligned with point 2. The saved points and objects are back in view."
        }
    }

    fun placeObject(current: Site, asset: Asset, hit: HitResult, p: ArCapture.SitePosition) {
        val snap = if (asset.category == AssetCategory.PLANT && settings.snapPlants) {
            PlacedObjects.snapTarget(current.placed, p.east, p.north)
        } else {
            null
        }
        val id = newObjectId()
        if (snap != null) {
            val parentName = current.placed.firstOrNull { it.id == snap.parentId }
                ?.let { AssetCatalog.find(it.assetId)?.name }
                ?: "pot or bed"
            recordEdit("Placed ${asset.name} in the $parentName", current)
            onSave(
                current.copy(
                    placed = current.placed + PlacedObject(id, asset.id, snap.eastM, snap.northM, snap.upM, 0.0, snap.parentId),
                ),
            )
            message = "${asset.name} is in the $parentName. Tap the floor for more, or tap Done."
        } else {
            val anchor = hit.anchorOrThrow()
            anchors[id] = anchor
            revisions[id] = 0
            recordEdit("Placed ${asset.name}", current)
            onSave(current.copy(placed = current.placed + PlacedObject(id, asset.id, p.east, p.north, p.up, 0.0, null)))
            message = "Placed ${asset.name}. Tap it to select it, or keep tapping the floor."
        }
    }

    fun moveObject(current: Site, id: String, hit: HitResult, p: ArCapture.SitePosition) {
        val obj = current.placed.firstOrNull { it.id == id }
        if (obj == null) {
            movingId = null
            throw SurveyException("That object is no longer on the site.")
        }
        val asset = AssetCatalog.find(obj.assetId)
        val snap = if (asset?.category == AssetCategory.PLANT && settings.snapPlants) {
            PlacedObjects.snapTarget(current.placed.filter { it.id != id }, p.east, p.north)
        } else {
            null
        }
        // Make the anchor first: if AR refuses, the object stays where it was.
        val newAnchor = if (snap == null) hit.anchorOrThrow() else null
        recordEdit("Moved ${asset?.name ?: "object"}", current)
        movingId = null
        anchors.remove(id)?.release()
        if (newAnchor != null) {
            anchors[id] = newAnchor
            revisions[id] = (revisions[id] ?: 0) + 1
        }
        onSave(current.copy(placed = PlacedObjects.moveTo(current.placed, id, p.east, p.north, p.up, snap)))
        message = "Moved ${asset?.name ?: "the object"}."
    }

    fun selectOrCapture(current: Site, p: ArCapture.SitePosition) {
        val tapped = PlacedObjects.hitTest(current.placed, p.east, p.north)
        if (tapped != null) {
            selectedId = tapped.id
            message = "Selected ${AssetCatalog.find(tapped.assetId)?.name ?: "object"}. Turn it, move it or remove it."
            return
        }
        if (selectedId != null) {
            selectedId = null
            message = "Deselected. Tap the floor again to add a survey point."
            return
        }
        recordEdit("Added point ${current.points.size + 1}", current)
        onSave(ArCapture.addPoint(current, p))
        message = "Point ${current.points.size + 1} placed, " +
            "${"%.2f".format(p.east)} m east, ${"%.2f".format(p.north)} m north, " +
            "${"%.2f".format(p.up)} m above the origin ground."
    }

    fun placeAt(event: MotionEvent) {
        val arFrame = latestFrame.get()
        if (arFrame == null || arFrame.camera.trackingState != TrackingState.TRACKING) {
            message = "AR is still finding the floor. Move the phone a little, then tap again."
            return
        }
        val hit = arFrame.hitTest(event).firstOrNull { result ->
            val trackable = result.trackable
            trackable is Plane &&
                trackable.type == Plane.Type.HORIZONTAL_UPWARD_FACING &&
                trackable.isPoseInPolygon(result.hitPose)
        }
        if (hit == null) {
            message = "No floor under that point. Tap a flat part of the floor."
            return
        }
        val pose = hit.hitPose
        val world = ArCapture.WorldPoint(pose.tx().toDouble(), pose.ty().toDouble(), pose.tz().toDouble())
        val current = siteNow.value
        try {
            val f = frame
            val moving = movingId
            val asset = armed
            when {
                current.points.isEmpty() -> startSurvey(current, world)
                f == null -> alignWith(current, world)
                moving != null -> moveObject(current, moving, hit, f.toSite(world))
                asset != null -> placeObject(current, asset, hit, f.toSite(world))
                else -> selectOrCapture(current, f.toSite(world))
            }
        } catch (e: SurveyException) {
            message = e.message ?: "Could not place that."
        }
    }

    val selected = selectedId?.let { id -> site.placed.firstOrNull { it.id == id } }
    val selectedName = selected?.let { AssetCatalog.find(it.assetId)?.name }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("AR capture: ${site.name}", maxLines = 1) },
                navigationIcon = { TextButton(onClick = onBack) { Text("Back") } },
                actions = { TextButton(onClick = { showSettings = true }) { Text("Settings") } },
            )
        },
    ) { padding ->
        Box(Modifier.padding(padding).fillMaxSize()) {
            if (cameraGranted) {
                ARSceneView(
                    modifier = Modifier.fillMaxSize(),
                    engine = engine,
                    materialLoader = materials,
                    planeRenderer = true,
                    sessionConfiguration = { session, config ->
                        // Depth gives real-world occlusion where the phone supports it. Without it, AR still works.
                        if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) {
                            config.depthMode = Config.DepthMode.AUTOMATIC
                        }
                    },
                    onSessionUpdated = { session, arFrame ->
                        latestSession.set(session)
                        latestFrame.set(arFrame)
                    },
                    onSessionFailed = { e -> message = "AR could not start on this phone: ${e.message ?: "unknown error"}" },
                    onTouchEvent = { event, _ ->
                        if (event.actionMasked == MotionEvent.ACTION_UP) placeAt(event)
                        true
                    },
                ) {
                    val now = siteNow.value
                    now.placed.filter { it.parentId == null }.forEach { obj ->
                        val asset = AssetCatalog.find(obj.assetId) ?: return@forEach
                        val anchor = anchors[obj.id] ?: return@forEach
                        key(obj.id, revisions[obj.id] ?: 0) {
                            AnchorNode(anchor = anchor) {
                                AssetNodes(
                                    asset = asset,
                                    yawDeg = obj.yawDeg,
                                    base = Position(0f, 0f, 0f),
                                    colors = colors,
                                    contactRadiusM = asset.footprintRadiusM() * 0.85,
                                    ringRadiusM = if (selectedId == obj.id) asset.footprintRadiusM() + 0.06 else null,
                                )
                                val surface = asset.plantingSurface
                                if (surface != null) {
                                    now.placed.filter { it.parentId == obj.id }.forEach { child ->
                                        val childAsset = AssetCatalog.find(child.assetId) ?: return@forEach
                                        key(child.id) {
                                            AssetNodes(
                                                asset = childAsset,
                                                yawDeg = child.yawDeg,
                                                base = Position(0f, surface.heightM.toFloat(), 0f),
                                                colors = colors,
                                                contactRadiusM = null,
                                                ringRadiusM = if (selectedId == child.id) surface.radiusM + 0.02 else null,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                Column(
                    Modifier.align(Alignment.Center).padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        "AR capture needs the camera to see the floor. Your points and the 3D view work without it.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    if (cameraBlocked) {
                        Button(onClick = { openAppSettings() }) { Text("Open app settings") }
                    } else {
                        Button(onClick = { requestCamera.launch(Manifest.permission.CAMERA) }) { Text("Allow camera") }
                    }
                }
            }
            Surface(
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(12.dp),
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                shape = MaterialTheme.shapes.medium,
            ) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "${site.points.size} points · ${site.placed.size} objects",
                        style = MaterialTheme.typography.titleSmall,
                    )
                    Text(message, style = MaterialTheme.typography.bodySmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { showAssets = true }) { Text("Assets") }
                        OutlinedButton(onClick = { undoLast() }, enabled = canUndo || movingId != null) { Text("Undo") }
                        OutlinedButton(onClick = { redoLast() }, enabled = canRedo) { Text("Redo") }
                    }
                    val armedAsset = armed
                    if (armedAsset != null) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Placing ${armedAsset.name}", modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                            TextButton(onClick = { armed = null; message = "Stopped placing." }) { Text("Done") }
                        }
                    }
                    if (movingId != null) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Tap the new spot on the floor", modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                            TextButton(onClick = { movingId = null; message = "Move cancelled." }) { Text("Cancel") }
                        }
                    }
                    if (selected != null) {
                        Text(
                            "Selected: $selectedName. Each turn is ${settings.turnStepDeg.toInt()}°.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { turnObject(siteNow.value, selected.id, -settings.turnStepDeg) }) {
                                Text("Turn left")
                            }
                            OutlinedButton(onClick = { turnObject(siteNow.value, selected.id, settings.turnStepDeg) }) {
                                Text("Turn right")
                            }
                            OutlinedButton(onClick = {
                                armed = null
                                movingId = selected.id
                                message = "Tap the new spot on the floor for ${selectedName ?: "the object"}."
                            }) { Text("Move") }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { removeObject(siteNow.value, selected.id) }) { Text("Remove") }
                            TextButton(onClick = {
                                selectedId = null
                                message = "Deselected. Tap the floor to add a survey point."
                            }) { Text("Deselect") }
                        }
                    }
                    Text(
                        "North here is the direction the phone faced when AR started, not a compass bearing, unless two points lined the site up.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            AssetPanel(
                visible = showAssets,
                onPick = { asset ->
                    armed = asset
                    selectedId = null
                    movingId = null
                    showAssets = false
                    message = "Tap the floor to place ${asset.name}. A plant tapped inside a pot or bed goes into it."
                },
                onClose = { showAssets = false },
            )
            if (showSettings) {
                ArSettingsDialog(
                    settings = settings,
                    onChange = { updated ->
                        settings = updated
                        ArSettingsStore.save(context, updated)
                    },
                    onClose = { showSettings = false },
                )
            }
        }
    }
}
