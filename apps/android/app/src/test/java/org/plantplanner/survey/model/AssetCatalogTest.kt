package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AssetCatalogTest {

    @Test
    fun everyAssetIdIsUniqueAndFindable() {
        val ids = AssetCatalog.all.map { it.id }
        assertEquals(ids.size, ids.toSet().size)
        ids.forEach { assertNotNull(AssetCatalog.find(it)) }
        assertNull(AssetCatalog.find("no-such-asset"))
    }

    @Test
    fun theCatalogHasBedsPotsAndPlants() {
        val categories = AssetCatalog.all.map { it.category }.toSet()
        assertEquals(setOf(AssetCategory.BED, AssetCategory.POT, AssetCategory.PLANT), categories)
    }

    @Test
    fun raisedBedIsOnePointTwoByPointSixByPointThreeMetres() {
        val size = AssetCatalog.find("raised-bed")!!.size()
        assertEquals(1.2, size.widthM, 1e-9)
        assertEquals(0.6, size.depthM, 1e-9)
        assertEquals(0.3, size.heightM, 1e-9)
        assertEquals("1.20 × 0.60 × 0.30 m", AssetCatalog.sizeLabel(AssetCatalog.find("raised-bed")!!))
    }

    @Test
    fun smallTreeIsTwoPointTwoMetresHigh() {
        assertEquals(2.2, AssetCatalog.find("small-tree")!!.size().heightM, 1e-9)
    }

    @Test
    fun bedsAndPotsTakePlantsAndPlantsDoNot() {
        AssetCatalog.all.forEach { asset ->
            val takesPlants = asset.category == AssetCategory.BED || asset.category == AssetCategory.POT
            assertEquals(asset.id, takesPlants, asset.plantingSurface != null)
        }
    }

    @Test
    fun aPlantingSurfaceSitsInsideItsContainer() {
        AssetCatalog.all.mapNotNull { asset -> asset.plantingSurface?.let { asset to it } }.forEach { (asset, surface) ->
            val s = asset.size()
            assertTrue("${asset.id} soil above its top", surface.heightM <= s.heightM + 1e-9)
            assertTrue("${asset.id} planting radius wider than the asset", surface.radiusM <= asset.footprintRadiusM())
        }
    }

    @Test
    fun aSingleBoxReachesHalfItsWidthFromItsCentre() {
        val box = Asset(
            "b", "Box", AssetCategory.BED,
            listOf(AssetPart(PartShape.BOX, 0.5, 0.0, 0.0, 2.0, 1.0, 1.0, 0xFF000000L)),
        )
        assertEquals(1.5, box.footprintRadiusM(), 1e-9)
    }
}
