package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class IsoThumbnailTest {

    private fun box(color: Long) = Asset(
        "b", "Box", AssetCategory.BED,
        listOf(AssetPart(PartShape.BOX, 0.0, 0.5, 0.0, 1.0, 1.0, 1.0, color)),
    )

    @Test
    fun aBoxShowsItsTopAndTwoSidesOnly() {
        assertEquals(3, IsoThumbnail.faces(box(0xFF808080L)).size)
    }

    @Test
    fun theFacesOfABoxAreShadedDifferently() {
        val blues = IsoThumbnail.faces(box(0xFF808080L)).map { it.color and 0xFFL }
        assertTrue("faces should not all share one shade", blues.toSet().size > 1)
    }

    @Test
    fun facesAreSortedFarthestFirst() {
        val faces = IsoThumbnail.faces(AssetCatalog.find("raised-bed")!!)
        val depths = faces.map { it.depth }
        assertEquals(depths.sorted(), depths)
    }

    @Test
    fun aCylinderShowsOneTopAndAboutHalfItsSides() {
        val cylinder = Asset(
            "c", "Cylinder", AssetCategory.POT,
            listOf(AssetPart(PartShape.CYLINDER, 0.0, 0.5, 0.0, 1.0, 1.0, 1.0, 0xFF808080L)),
        )
        val sides = IsoThumbnail.faces(cylinder).size - 1
        assertTrue("visible sides $sides", sides in 7..11)
    }

    @Test
    fun everyCatalogAssetDrawsSomething() {
        AssetCatalog.all.forEach { asset ->
            val faces = IsoThumbnail.faces(asset)
            assertTrue(asset.id, faces.isNotEmpty())
            assertNotNull(IsoThumbnail.bounds(faces))
        }
    }

    @Test
    fun boundsOfNothingAreNull() {
        assertNull(IsoThumbnail.bounds(emptyList()))
    }

    @Test
    fun shadingKeepsAlphaAndDarkensColour() {
        assertEquals(0xFF404040L, IsoThumbnail.shade(0xFF808080L, 0.5))
        assertEquals(0xFF0000FFL, IsoThumbnail.shade(0xFF0000FFL, 1.0))
    }
}
