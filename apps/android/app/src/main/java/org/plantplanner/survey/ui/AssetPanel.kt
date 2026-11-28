package org.plantplanner.survey.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import org.plantplanner.survey.model.Asset
import org.plantplanner.survey.model.AssetCatalog
import org.plantplanner.survey.model.IsoThumbnail

/**
 * The asset list, slid in from the right over the AR view. Each row has a picture of the model,
 * its name, category and size. Tapping a row picks the asset for placing.
 */
@Composable
fun BoxScope.AssetPanel(visible: Boolean, onPick: (Asset) -> Unit, onClose: () -> Unit) {
    AnimatedVisibility(
        visible = visible,
        modifier = Modifier.matchParentSize(),
        enter = fadeIn(),
        exit = fadeOut(),
    ) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.4f)).clickable(onClick = onClose))
    }
    AnimatedVisibility(
        visible = visible,
        modifier = Modifier.align(Alignment.CenterEnd),
        enter = slideInHorizontally(initialOffsetX = { it }),
        exit = slideOutHorizontally(targetOffsetX = { it }),
    ) {
        Surface(
            modifier = Modifier.fillMaxHeight().fillMaxWidth(0.86f),
            color = MaterialTheme.colorScheme.surface,
            shadowElevation = 8.dp,
        ) {
            Column(Modifier.fillMaxSize().padding(12.dp)) {
                Text("Assets", style = MaterialTheme.typography.titleLarge)
                Text(
                    "Tap an asset, then tap the floor to place it. Sizes are in metres. The models are simple stand-ins; they carry no growth or species data.",
                    style = MaterialTheme.typography.bodySmall,
                )
                Spacer(Modifier.size(8.dp))
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(AssetCatalog.all, key = { it.id }) { asset ->
                        AssetRow(asset = asset, onClick = { onPick(asset) })
                    }
                }
                TextButton(onClick = onClose) { Text("Close") }
            }
        }
    }
}

@Composable
private fun AssetRow(asset: Asset, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AssetThumbnail(asset = asset, modifier = Modifier.size(88.dp))
        Spacer(Modifier.width(12.dp))
        Column {
            Text(asset.name, style = MaterialTheme.typography.titleMedium)
            Text(
                "${asset.category.label} · ${AssetCatalog.sizeLabel(asset)}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

/** A flat picture of [asset] from one isometric angle, drawn from the same parts as the 3D model. */
@Composable
fun AssetThumbnail(asset: Asset, modifier: Modifier = Modifier) {
    val faces = remember(asset.id) { IsoThumbnail.faces(asset) }
    val bounds = remember(asset.id) { IsoThumbnail.bounds(faces) }
    val background = MaterialTheme.colorScheme.surfaceVariant
    Canvas(
        modifier
            .background(background, RoundedCornerShape(10.dp))
            .semantics { contentDescription = "Picture of ${asset.name}" },
    ) {
        val b = bounds ?: return@Canvas
        val scale = minOf(size.width / b.width.toFloat(), size.height / b.height.toFloat()) * 0.85f
        val offsetX = (size.width - b.width.toFloat() * scale) / 2f - b.minX.toFloat() * scale
        val offsetY = (size.height - b.height.toFloat() * scale) / 2f - b.minY.toFloat() * scale
        faces.forEach { face ->
            val path = Path()
            face.points.forEachIndexed { i, (x, y) ->
                val px = x.toFloat() * scale + offsetX
                val py = y.toFloat() * scale + offsetY
                if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
            }
            path.close()
            drawPath(path, Color(face.color.toInt()))
        }
    }
}
