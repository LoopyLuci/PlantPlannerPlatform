package org.plantplanner.survey.model

import kotlin.math.cos
import kotlin.math.sin

/**
 * Works out where each part of an asset goes around an object's base, in scene axes: x east, y up,
 * z minus north, in metres. The same layout draws the asset in AR, in the 3D view and in the
 * asset list, so they cannot disagree about its shape.
 */
object AssetLayout {

    /** A part ready to draw. [x], [y] and [z] are its centre, relative to the base. */
    data class DrawPart(
        val shape: PartShape,
        val width: Double,
        val height: Double,
        val depth: Double,
        val color: Long,
        val x: Double,
        val y: Double,
        val z: Double,
        /** Turn about the vertical axis in degrees. Used for boxes. */
        val rotationYDeg: Double,
    )

    /** The parts of [asset] turned clockwise by [yawDeg] from north. */
    fun drawParts(asset: Asset, yawDeg: Double): List<DrawPart> {
        val theta = Math.toRadians(yawDeg)
        val c = cos(theta)
        val s = sin(theta)
        return asset.parts.map { p ->
            // Clockwise from north on the map: east maps to south at 90 degrees.
            val east = p.cx * c + p.cz * s
            val north = -p.cx * s + p.cz * c
            DrawPart(
                shape = p.shape,
                width = p.width,
                height = p.height,
                depth = p.depth,
                color = p.color,
                x = east,
                y = p.cy,
                z = -north,
                rotationYDeg = -yawDeg,
            )
        }
    }
}
