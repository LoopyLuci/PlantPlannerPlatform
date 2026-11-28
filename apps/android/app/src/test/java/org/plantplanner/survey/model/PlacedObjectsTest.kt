package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PlacedObjectsTest {

    private val pot = PlacedObject("pot", "terracotta-pot", eastM = 2.0, northM = 3.0, upM = 0.0, yawDeg = 0.0, parentId = null)
    private val plant = PlacedObject("plant", "shrub", eastM = 2.0, northM = 3.0, upM = 0.28, yawDeg = 0.0, parentId = "pot")
    private val lone = PlacedObject("lone", "shrub", eastM = 5.0, northM = 5.0, upM = 0.0, yawDeg = 0.0, parentId = null)

    @Test
    fun aPlantDroppedInsideAPotLandsOnItsSoil() {
        val snap = PlacedObjects.snapTarget(listOf(pot), 2.05, 3.02)!!
        assertEquals("pot", snap.parentId)
        assertEquals(2.0, snap.eastM, 1e-9)
        assertEquals(3.0, snap.northM, 1e-9)
        assertEquals(0.28, snap.upM, 1e-9)
    }

    @Test
    fun aPlantDroppedOutsideThePotRimStaysOnTheGround() {
        assertNull(PlacedObjects.snapTarget(listOf(pot), 2.5, 3.0))
    }

    @Test
    fun anObjectAlreadyInAPotIsNotAPlantingSurface() {
        assertNull(PlacedObjects.snapTarget(listOf(plant), 2.0, 3.0))
    }

    @Test
    fun aTapOnAPlantInAPotSelectsThePlantNotThePot() {
        assertEquals("plant", PlacedObjects.hitTest(listOf(pot, plant), 2.0, 3.0)!!.id)
    }

    @Test
    fun aTapOnThePotBesideASmallPlantSelectsThePot() {
        val herb = PlacedObject("herb", "herb", eastM = 2.0, northM = 3.0, upM = 0.13, yawDeg = 0.0, parentId = "pot")
        assertEquals("pot", PlacedObjects.hitTest(listOf(pot, herb), 2.14, 3.0)!!.id)
    }

    @Test
    fun aTapFarFromEverythingSelectsNothing() {
        assertNull(PlacedObjects.hitTest(listOf(pot, plant, lone), 10.0, 10.0))
    }

    @Test
    fun removingAPotAlsoRemovesThePlantInIt() {
        val left = PlacedObjects.remove(listOf(pot, plant, lone), "pot")
        assertEquals(listOf("lone"), left.map { it.id })
    }

    @Test
    fun removingAPlantLeavesThePotInPlace() {
        val left = PlacedObjects.remove(listOf(pot, plant), "plant")
        assertEquals(listOf("pot"), left.map { it.id })
    }

    @Test
    fun turningWrapsAround360() {
        val turned = PlacedObjects.turn(listOf(lone.copy(yawDeg = 350.0)), "lone", 45.0)
        assertEquals(35.0, turned.single().yawDeg, 1e-9)
    }

    @Test
    fun turningBackwardsWrapsToo() {
        val turned = PlacedObjects.turn(listOf(lone.copy(yawDeg = 10.0)), "lone", -45.0)
        assertEquals(325.0, turned.single().yawDeg, 1e-9)
    }

    @Test
    fun movingAPotCarriesThePlantToItsNewSpot() {
        val moved = PlacedObjects.moveTo(listOf(pot, plant), "pot", east = 7.0, north = 8.0, up = 0.0, snap = null)
        val newPot = moved.first { it.id == "pot" }
        val newPlant = moved.first { it.id == "plant" }
        assertEquals(7.0, newPot.eastM, 1e-9)
        assertEquals(7.0, newPlant.eastM, 1e-9)
        assertEquals(8.0, newPlant.northM, 1e-9)
        assertEquals(0.28, newPlant.upM, 1e-9)
        assertEquals("pot", newPlant.parentId)
    }

    @Test
    fun movingAPlantIntoAPotSnapsIt() {
        val snap = PlacedObjects.Snap("pot", 2.0, 3.0, 0.28)
        val moved = PlacedObjects.moveTo(listOf(pot, lone), "lone", east = 9.0, north = 9.0, up = 0.0, snap = snap)
        val placed = moved.first { it.id == "lone" }
        assertEquals("pot", placed.parentId)
        assertEquals(2.0, placed.eastM, 1e-9)
        assertEquals(0.28, placed.upM, 1e-9)
    }

    @Test
    fun movingAPlantOutOfAPotLeavesItOnTheGround() {
        val moved = PlacedObjects.moveTo(listOf(pot, plant), "plant", east = 4.0, north = 4.0, up = 0.0, snap = null)
        val out = moved.first { it.id == "plant" }
        assertNull(out.parentId)
        assertEquals(4.0, out.eastM, 1e-9)
        assertEquals(0.0, out.upM, 1e-9)
        assertNull(moved.first { it.id == "pot" }.parentId)
    }
}
