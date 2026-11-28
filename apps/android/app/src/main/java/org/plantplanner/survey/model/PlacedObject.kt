package org.plantplanner.survey.model

import kotlin.math.hypot

/**
 * An asset put on the site. Its base sits at ([eastM], [northM], [upM]) in the site frame, and it
 * faces [yawDeg] degrees clockwise from north. A plant put in a pot or bed has [parentId] set and
 * sits on that object's planting surface.
 */
data class PlacedObject(
    val id: String,
    val assetId: String,
    /** Metres east of the origin. */
    val eastM: Double,
    /** Metres north of the origin. */
    val northM: Double,
    /** Metres above the origin's ground, at the base. */
    val upM: Double,
    /** Clockwise from north, 0 to 360. */
    val yawDeg: Double,
    /** The pot or bed this object sits in, or null when it stands on the ground. */
    val parentId: String?,
)

/** Rules for placed objects. Pure, so they are unit tested without AR. */
object PlacedObjects {

    /** Where a plant lands when dropped into a planting surface. */
    data class Snap(val parentId: String, val eastM: Double, val northM: Double, val upM: Double)

    /**
     * The planting surface that a plant dropped at ([east], [north]) lands on, or null when none is
     * close enough. The nearest surface wins. Only objects on the ground take plants.
     */
    fun snapTarget(objects: List<PlacedObject>, east: Double, north: Double): Snap? {
        var best: Snap? = null
        var bestDistance = Double.MAX_VALUE
        for (obj in objects) {
            if (obj.parentId != null) continue
            val surface = AssetCatalog.find(obj.assetId)?.plantingSurface ?: continue
            val d = hypot(east - obj.eastM, north - obj.northM)
            if (d <= surface.radiusM && d < bestDistance) {
                bestDistance = d
                best = Snap(obj.id, obj.eastM, obj.northM, obj.upM + surface.heightM)
            }
        }
        return best
    }

    /**
     * The object that a tap at ([east], [north]) lands on, or null. A plant in a pot wins over the
     * pot. Otherwise the nearest object wins.
     */
    fun hitTest(objects: List<PlacedObject>, east: Double, north: Double): PlacedObject? {
        var best: PlacedObject? = null
        var bestKey = Pair(Int.MAX_VALUE, Double.MAX_VALUE)
        for (obj in objects) {
            val asset = AssetCatalog.find(obj.assetId) ?: continue
            val d = hypot(east - obj.eastM, north - obj.northM)
            if (d > asset.footprintRadiusM()) continue
            val key = Pair(if (obj.parentId != null) 0 else 1, d)
            if (key.first < bestKey.first || (key.first == bestKey.first && key.second < bestKey.second)) {
                best = obj
                bestKey = key
            }
        }
        return best
    }

    /** The ids of everything that sits in [id], directly or through another object. */
    fun descendantIds(objects: List<PlacedObject>, id: String): Set<String> {
        val found = LinkedHashSet<String>()
        var frontier = listOf(id)
        while (frontier.isNotEmpty()) {
            val next = objects.filter { it.parentId in frontier && it.id !in found }.map { it.id }
            found += next
            frontier = next
        }
        return found
    }

    /** [objects] without [id] and without anything that sits in it. */
    fun remove(objects: List<PlacedObject>, id: String): List<PlacedObject> {
        val gone = descendantIds(objects, id) + id
        return objects.filter { it.id !in gone }
    }

    /** Turns the object by [deltaDeg] clockwise, keeping the result between 0 and 360. */
    fun turn(objects: List<PlacedObject>, id: String, deltaDeg: Double): List<PlacedObject> =
        objects.map { if (it.id == id) it.copy(yawDeg = normaliseDegrees(it.yawDeg + deltaDeg)) else it }

    /**
     * Moves an object to ([east], [north]) at height [up], or into [snap] when one is given. The
     * objects in it follow, and stay on its planting surface.
     */
    fun moveTo(
        objects: List<PlacedObject>,
        id: String,
        east: Double,
        north: Double,
        up: Double,
        snap: Snap?,
    ): List<PlacedObject> {
        val moved = objects.map { obj ->
            when {
                obj.id != id -> obj
                snap != null -> obj.copy(eastM = snap.eastM, northM = snap.northM, upM = snap.upM, parentId = snap.parentId)
                else -> obj.copy(eastM = east, northM = north, upM = up, parentId = null)
            }
        }
        val mover = moved.firstOrNull { it.id == id } ?: return moved
        val surface = AssetCatalog.find(mover.assetId)?.plantingSurface ?: return moved
        return moved.map { child ->
            if (child.parentId == id) {
                child.copy(eastM = mover.eastM, northM = mover.northM, upM = mover.upM + surface.heightM)
            } else {
                child
            }
        }
    }

    private fun normaliseDegrees(deg: Double): Double = ((deg % 360.0) + 360.0) % 360.0
}
