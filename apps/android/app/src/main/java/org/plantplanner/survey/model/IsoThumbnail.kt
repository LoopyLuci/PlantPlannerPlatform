package org.plantplanner.survey.model

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Draws an asset as a flat picture from one isometric angle. The viewer sits on the (east, up,
 * north) diagonal. Only faces that point at the viewer are drawn, shaded by their direction, and
 * sorted so nearer faces cover farther ones. Output is in picture units, with y pointing down.
 */
object IsoThumbnail {

    /** One flat face in picture units. [depth] orders faces: a smaller value is farther away. */
    data class Face(val points: List<Pair<Double, Double>>, val color: Long, val depth: Double)

    /** The area the faces cover, in picture units. */
    data class Bounds(val minX: Double, val minY: Double, val width: Double, val height: Double)

    private const val SIDES = 20
    private const val SPHERE_POINTS = 24
    private val LIGHT = normalise(0.4, 1.0, 0.6)

    /** The visible faces of [asset], nearest last. */
    fun faces(asset: Asset): List<Face> {
        val out = ArrayList<Face>()
        asset.parts.forEach { out += partFaces(it) }
        return out.sortedBy { it.depth }
    }

    /** The bounds of [faces], or null when there are none. */
    fun bounds(faces: List<Face>): Bounds? {
        if (faces.isEmpty()) return null
        val xs = faces.flatMap { f -> f.points.map { it.first } }
        val ys = faces.flatMap { f -> f.points.map { it.second } }
        val minX = xs.min()
        val minY = ys.min()
        return Bounds(minX, minY, xs.max() - minX, ys.max() - minY)
    }

    private fun partFaces(p: AssetPart): List<Face> {
        val x0 = p.cx - p.halfX
        val x1 = p.cx + p.halfX
        val y0 = p.cy - p.halfY
        val y1 = p.cy + p.halfY
        val z0 = p.cz - p.halfZ
        val z1 = p.cz + p.halfZ
        return when (p.shape) {
            PartShape.BOX -> listOf(
                planar(p.color, listOf(v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)), 0.0, 1.0, 0.0),
                planar(p.color, listOf(v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)), 1.0, 0.0, 0.0),
                planar(p.color, listOf(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)), 0.0, 0.0, 1.0),
            ).filterNotNull()
            PartShape.CYLINDER -> cylinderFaces(p, y0, y1)
            PartShape.CONE -> coneFaces(p, y0, y1)
            PartShape.SPHERE -> listOf(sphereFace(p))
        }
    }

    private fun cylinderFaces(p: AssetPart, y0: Double, y1: Double): List<Face> {
        val r = p.halfX
        val out = ArrayList<Face>()
        for (k in 0 until SIDES) {
            val a = 2 * PI * k / SIDES
            val b = 2 * PI * (k + 1) / SIDES
            val mid = (a + b) / 2
            val nx = cos(mid)
            val nz = sin(mid)
            val quad = listOf(
                v(p.cx + r * cos(a), y0, p.cz + r * sin(a)),
                v(p.cx + r * cos(b), y0, p.cz + r * sin(b)),
                v(p.cx + r * cos(b), y1, p.cz + r * sin(b)),
                v(p.cx + r * cos(a), y1, p.cz + r * sin(a)),
            )
            planar(p.color, quad, nx, 0.0, nz)?.let { out += it }
        }
        val top = (0 until SIDES).map { k ->
            val a = 2 * PI * k / SIDES
            v(p.cx + r * cos(a), y1, p.cz + r * sin(a))
        }
        planar(p.color, top, 0.0, 1.0, 0.0)?.let { out += it }
        return out
    }

    private fun coneFaces(p: AssetPart, y0: Double, y1: Double): List<Face> {
        val r = p.halfX
        val h = y1 - y0
        val apex = v(p.cx, y1, p.cz)
        val out = ArrayList<Face>()
        for (k in 0 until SIDES) {
            val a = 2 * PI * k / SIDES
            val b = 2 * PI * (k + 1) / SIDES
            val mid = (a + b) / 2
            // The outward normal of a cone side tilts up by the ratio of radius to height.
            val nx = cos(mid) * h
            val ny = r
            val nz = sin(mid) * h
            val tri = listOf(
                apex,
                v(p.cx + r * cos(a), y0, p.cz + r * sin(a)),
                v(p.cx + r * cos(b), y0, p.cz + r * sin(b)),
            )
            planar(p.color, tri, nx, ny, nz)?.let { out += it }
        }
        return out
    }

    private fun sphereFace(p: AssetPart): Face {
        val (cxS, cyS) = project(p.cx, p.cy, p.cz)
        val r = p.halfX
        val points = (0 until SPHERE_POINTS).map { k ->
            val t = 2 * PI * k / SPHERE_POINTS
            (cxS + r * cos(t)) to (cyS + r * sin(t))
        }
        return Face(points, shade(p.color, 1.0), p.cx + p.cy + p.cz)
    }

    /**
     * A flat polygon with outward normal ([nx], [ny], [nz]), or null when it faces away from the
     * viewer. The viewer direction is (1, 1, 1).
     */
    private fun planar(color: Long, corners: List<Vec>, nx: Double, ny: Double, nz: Double): Face? {
        val facing = nx + ny + nz
        if (facing <= 0.0) return null
        val len = sqrt(nx * nx + ny * ny + nz * nz)
        val diffuse = max(0.0, (nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z) / len)
        val points = corners.map { project(it.x, it.y, it.z) }
        val depth = corners.sumOf { it.x + it.y + it.z } / corners.size
        return Face(points, shade(color, 0.55 + 0.45 * diffuse), depth)
    }

    private data class Vec(val x: Double, val y: Double, val z: Double)

    private fun v(x: Double, y: Double, z: Double) = Vec(x, y, z)

    /** Projects a point to picture units. (1, 1, 1) projects to the origin, so it is the view direction. */
    private fun project(x: Double, y: Double, z: Double): Pair<Double, Double> =
        ((x - z) * COS30) to ((x + z) * SIN30 - y)

    private const val COS30 = 0.8660254037844386
    private const val SIN30 = 0.5

    private fun normalise(x: Double, y: Double, z: Double): Vec {
        val len = sqrt(x * x + y * y + z * z)
        return Vec(x / len, y / len, z / len)
    }

    /** Scales the red, green and blue of [argb] by [k], keeping alpha. */
    internal fun shade(argb: Long, k: Double): Long {
        val a = argb and 0xFF000000L
        fun channel(shift: Int): Long {
            val c = (argb shr shift) and 0xFFL
            return min(255L, max(0L, (c * k).toLong()))
        }
        return a or (channel(16) shl 16) or (channel(8) shl 8) or channel(0)
    }
}
