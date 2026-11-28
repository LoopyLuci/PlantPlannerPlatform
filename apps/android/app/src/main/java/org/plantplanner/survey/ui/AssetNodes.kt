package org.plantplanner.survey.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.google.android.filament.MaterialInstance
import io.github.sceneview.SceneScope
import io.github.sceneview.loaders.MaterialLoader
import io.github.sceneview.math.Position
import io.github.sceneview.math.Size
import org.plantplanner.survey.model.Asset
import org.plantplanner.survey.model.AssetLayout
import org.plantplanner.survey.model.PartShape

/** One colour material per ARGB colour. Nodes share them, so each colour is made once. */
class ColorMaterials(private val loader: MaterialLoader) {

    private val cache = HashMap<Long, MaterialInstance>()

    fun get(argb: Long): MaterialInstance =
        cache.getOrPut(argb) { loader.createColorInstance(Color(argb.toInt())) }

    companion object {
        /** The dark patch under a standing object, so it does not look like it floats. */
        const val CONTACT = 0xFF2B2620L

        /** The ring around a selected object. */
        const val SELECTED = 0xFFFFB000L
    }
}

/**
 * Draws an asset's parts at [base] (in scene axes, x east, y up, z minus north). [contactRadiusM]
 * adds a flat dark patch on the ground under the asset; [ringRadiusM] adds a selection ring. Both
 * are optional, because an asset in a pot has no ground under it.
 */
@Composable
fun SceneScope.AssetNodes(
    asset: Asset,
    yawDeg: Double,
    base: Position,
    colors: ColorMaterials,
    contactRadiusM: Double?,
    ringRadiusM: Double?,
) {
    if (contactRadiusM != null) {
        CylinderNode(
            radius = contactRadiusM.toFloat(),
            height = 0.003f,
            center = Position(0f, 0f, 0f),
            sideCount = 32,
            materialInstance = colors.get(ColorMaterials.CONTACT),
            position = Position(base.x, base.y + 0.0015f, base.z),
        )
    }
    if (ringRadiusM != null) {
        CylinderNode(
            radius = ringRadiusM.toFloat(),
            height = 0.004f,
            center = Position(0f, 0f, 0f),
            sideCount = 48,
            materialInstance = colors.get(ColorMaterials.SELECTED),
            position = Position(base.x, base.y + 0.002f, base.z),
        )
    }
    AssetLayout.drawParts(asset, yawDeg).forEach { part ->
        val at = Position(base.x + part.x.toFloat(), base.y + part.y.toFloat(), base.z + part.z.toFloat())
        val turn = Position(0f, part.rotationYDeg.toFloat(), 0f)
        val material = colors.get(part.color)
        when (part.shape) {
            PartShape.BOX -> CubeNode(
                size = Size(part.width.toFloat(), part.height.toFloat(), part.depth.toFloat()),
                center = Position(0f, 0f, 0f),
                materialInstance = material,
                position = at,
                rotation = turn,
            )
            PartShape.CYLINDER -> CylinderNode(
                radius = (part.width / 2.0).toFloat(),
                height = part.height.toFloat(),
                center = Position(0f, 0f, 0f),
                sideCount = 24,
                materialInstance = material,
                position = at,
                rotation = turn,
            )
            PartShape.CONE -> ConeNode(
                radius = (part.width / 2.0).toFloat(),
                height = part.height.toFloat(),
                center = Position(0f, 0f, 0f),
                sideCount = 24,
                materialInstance = material,
                position = at,
                rotation = turn,
            )
            PartShape.SPHERE -> SphereNode(
                radius = (part.width / 2.0).toFloat(),
                center = Position(0f, 0f, 0f),
                stacks = 12,
                slices = 16,
                materialInstance = material,
                position = at,
                rotation = turn,
            )
        }
    }
}
