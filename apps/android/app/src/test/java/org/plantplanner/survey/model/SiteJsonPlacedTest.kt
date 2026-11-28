package org.plantplanner.survey.model

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SiteJsonPlacedTest {

    private val bed = PlacedObject("bed1", "raised-bed", 1.5, -2.25, 0.0, 90.0, parentId = null)
    private val plant = PlacedObject("plant1", "shrub", 1.5, -2.25, 0.30, 0.0, parentId = "pot1")

    @Test
    fun placedObjectsSurviveASaveAndLoad() {
        val site = Site("s1", "Garden", "2026-11-26T10:00:00Z", emptyList(), placed = listOf(bed, plant))
        val loaded = SiteJson.fromJson(SiteJson.toJson(site).toString())
        assertEquals(listOf(bed, plant), loaded.placed)
        assertNull(loaded.placed[0].parentId)
        assertEquals("pot1", loaded.placed[1].parentId)
    }

    @Test
    fun aSiteFileWithoutPlacedObjectsStillLoads() {
        val json = SiteJson.toJson(Site("s1", "Garden", "2026-11-26T10:00:00Z", emptyList())).toString()
        val without = JSONObject(json).apply { remove("placed") }.toString()
        assertTrue(SiteJson.fromJson(without).placed.isEmpty())
        assertEquals(0, SiteJson.fromJson(json).placed.size)
    }

    @Test
    fun aPlacedObjectWithoutAParentWritesNull() {
        val json = SiteJson.toJson(Site("s1", "Garden", "2026-11-26T10:00:00Z", emptyList(), placed = listOf(bed)))
        assertTrue(json.getJSONArray("placed").getJSONObject(0).isNull("parentId"))
    }
}
