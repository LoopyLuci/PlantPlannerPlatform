package org.plantplanner.survey.model

import java.util.Locale
import kotlin.math.abs

/** What an asset is for. Beds and pots take plants, and plants go into them. */
enum class AssetCategory(val label: String) {
    BED("Bed"),
    POT("Pot"),
    PLANT("Plant"),
}

/** The solid shape of one part of an asset. */
enum class PartShape { BOX, CYLINDER, CONE, SPHERE }

/**
 * One solid in an asset, in metres. The asset's frame has x east, y up and z north, with the middle
 * of its base at the origin when it faces north. For a box, [width] is east-west, [height] is up and
 * [depth] is north-south. For a cylinder, cone or sphere, [width] is the diameter; [depth] is unused.
 */
data class AssetPart(
    val shape: PartShape,
    val cx: Double,
    val cy: Double,
    val cz: Double,
    val width: Double,
    val height: Double,
    val depth: Double,
    /** ARGB colour, for example 0xFF8B5E3C. */
    val color: Long,
) {
    /** Half the extent along x (east). */
    val halfX: Double get() = width / 2.0

    /** Half the extent along z (north). */
    val halfZ: Double get() = if (shape == PartShape.BOX) depth / 2.0 else width / 2.0

    /** Half the extent along y (up). */
    val halfY: Double get() = if (shape == PartShape.SPHERE) width / 2.0 else height / 2.0
}

/** Where a plant sits inside an asset: the height of its soil and the inner radius that takes a plant. */
data class PlantingSurface(val heightM: Double, val radiusM: Double)

/** An asset's size in metres: east-west, north-south and height. */
data class AssetSize(val widthM: Double, val depthM: Double, val heightM: Double)

/**
 * A placeable 3D asset. The parts are simple solids, so an asset is a stand-in for its real shape,
 * not a detailed model. An asset carries no growth or species data.
 */
data class Asset(
    val id: String,
    val name: String,
    val category: AssetCategory,
    val parts: List<AssetPart>,
    val plantingSurface: PlantingSurface? = null,
) {
    init {
        require(parts.isNotEmpty()) { "An asset needs at least one part" }
    }

    /** The asset's size from all its parts together. */
    fun size(): AssetSize {
        val minX = parts.minOf { it.cx - it.halfX }
        val maxX = parts.maxOf { it.cx + it.halfX }
        val minY = parts.minOf { it.cy - it.halfY }
        val maxY = parts.maxOf { it.cy + it.halfY }
        val minZ = parts.minOf { it.cz - it.halfZ }
        val maxZ = parts.maxOf { it.cz + it.halfZ }
        return AssetSize(maxX - minX, maxZ - minZ, maxY - minY)
    }

    /** How far the asset reaches from its centre along the ground, in metres. Used to tap it. */
    fun footprintRadiusM(): Double = parts.maxOf { maxOf(abs(it.cx) + it.halfX, abs(it.cz) + it.halfZ) }
}

/** The assets a person can place. Ids are stable, because placed objects refer to them. */
object AssetCatalog {

    private const val WOOD = 0xFF8B5E3CL
    private const val WOOD_GREY = 0xFF9C8E7AL
    private const val SOIL = 0xFF4A3424L
    private const val TERRACOTTA = 0xFFB5532FL
    private const val SLATE = 0xFF5B6B7AL
    private const val SHRUB = 0xFF4E8F3AL
    private const val HERB = 0xFF6BA34CL
    private const val TOPIARY = 0xFF3E7D34L
    private const val BARK = 0xFF6D4C2FL

    val all: List<Asset> = listOf(
        Asset(
            id = "raised-bed", name = "Raised bed", category = AssetCategory.BED,
            parts = listOf(
                box(WOOD, cy = 0.15, width = 1.2, height = 0.3, depth = 0.6),
                box(SOIL, cy = 0.29, width = 1.12, height = 0.02, depth = 0.52),
            ),
            plantingSurface = PlantingSurface(heightM = 0.30, radiusM = 0.40),
        ),
        Asset(
            id = "round-bed", name = "Round bed", category = AssetCategory.BED,
            parts = listOf(
                cylinder(WOOD_GREY, cy = 0.15, diameter = 1.0, height = 0.3),
                cylinder(SOIL, cy = 0.29, diameter = 0.92, height = 0.02),
            ),
            plantingSurface = PlantingSurface(heightM = 0.30, radiusM = 0.42),
        ),
        Asset(
            id = "small-pot", name = "Small pot", category = AssetCategory.POT,
            parts = listOf(
                cylinder(TERRACOTTA, cy = 0.065, diameter = 0.15, height = 0.13),
                cylinder(SOIL, cy = 0.125, diameter = 0.13, height = 0.01),
            ),
            plantingSurface = PlantingSurface(heightM = 0.13, radiusM = 0.06),
        ),
        Asset(
            id = "terracotta-pot", name = "Terracotta pot", category = AssetCategory.POT,
            parts = listOf(
                cylinder(TERRACOTTA, cy = 0.14, diameter = 0.30, height = 0.28),
                cylinder(SOIL, cy = 0.27, diameter = 0.27, height = 0.02),
            ),
            plantingSurface = PlantingSurface(heightM = 0.28, radiusM = 0.13),
        ),
        Asset(
            id = "tub", name = "Tub", category = AssetCategory.POT,
            parts = listOf(
                cylinder(SLATE, cy = 0.20, diameter = 0.50, height = 0.40),
                cylinder(SOIL, cy = 0.39, diameter = 0.46, height = 0.02),
            ),
            plantingSurface = PlantingSurface(heightM = 0.40, radiusM = 0.22),
        ),
        Asset(
            id = "shrub", name = "Shrub", category = AssetCategory.PLANT,
            parts = listOf(sphere(SHRUB, cy = 0.30, diameter = 0.60)),
        ),
        Asset(
            id = "herb", name = "Herb", category = AssetCategory.PLANT,
            parts = listOf(sphere(HERB, cy = 0.125, diameter = 0.25)),
        ),
        Asset(
            id = "topiary", name = "Cone topiary", category = AssetCategory.PLANT,
            parts = listOf(cone(TOPIARY, cy = 0.5, diameter = 0.5, height = 1.0)),
        ),
        Asset(
            id = "small-tree", name = "Small tree", category = AssetCategory.PLANT,
            parts = listOf(
                cylinder(BARK, cy = 0.5, diameter = 0.12, height = 1.0),
                sphere(SHRUB, cy = 1.6, diameter = 1.2),
            ),
        ),
    )

    private val byId: Map<String, Asset> = all.associateBy { it.id }

    /** The asset with this id, or null when no asset has it. */
    fun find(id: String): Asset? = byId[id]

    /** Size as "width × depth × height m", for example "1.20 × 0.60 × 0.30 m". */
    fun sizeLabel(asset: Asset): String {
        val s = asset.size()
        return String.format(Locale.ROOT, "%.2f × %.2f × %.2f m", s.widthM, s.depthM, s.heightM)
    }

    private fun box(color: Long, cy: Double, width: Double, height: Double, depth: Double) =
        AssetPart(PartShape.BOX, 0.0, cy, 0.0, width, height, depth, color)

    private fun cylinder(color: Long, cy: Double, diameter: Double, height: Double) =
        AssetPart(PartShape.CYLINDER, 0.0, cy, 0.0, diameter, height, diameter, color)

    private fun cone(color: Long, cy: Double, diameter: Double, height: Double) =
        AssetPart(PartShape.CONE, 0.0, cy, 0.0, diameter, height, diameter, color)

    private fun sphere(color: Long, cy: Double, diameter: Double) =
        AssetPart(PartShape.SPHERE, 0.0, cy, 0.0, diameter, diameter, diameter, color)
}
