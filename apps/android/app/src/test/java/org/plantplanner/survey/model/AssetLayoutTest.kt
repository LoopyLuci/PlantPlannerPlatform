package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Test

class AssetLayoutTest {

    private fun asset(cx: Double, cz: Double) = Asset(
        "t", "Test", AssetCategory.PLANT,
        listOf(AssetPart(PartShape.SPHERE, cx, 0.5, cz, 0.2, 0.2, 0.2, 0xFF000000L)),
    )

    @Test
    fun eastStaysEastAtZeroYaw() {
        val p = AssetLayout.drawParts(asset(cx = 1.0, cz = 0.0), 0.0).single()
        assertEquals(1.0, p.x, 1e-9)
        assertEquals(0.0, p.z, 1e-9)
        assertEquals(0.5, p.y, 1e-9)
    }

    @Test
    fun northIsMinusZInSceneAxes() {
        val p = AssetLayout.drawParts(asset(cx = 0.0, cz = 1.0), 0.0).single()
        assertEquals(0.0, p.x, 1e-9)
        assertEquals(-1.0, p.z, 1e-9)
    }

    @Test
    fun aQuarterTurnClockwiseMovesEastToSouth() {
        // Facing east (yaw 90), a part that was east of the centre is now south of it.
        val p = AssetLayout.drawParts(asset(cx = 1.0, cz = 0.0), 90.0).single()
        assertEquals(0.0, p.x, 1e-9)
        assertEquals(1.0, p.z, 1e-9)
    }

    @Test
    fun aQuarterTurnClockwiseMovesNorthToEast() {
        val p = AssetLayout.drawParts(asset(cx = 0.0, cz = 1.0), 90.0).single()
        assertEquals(1.0, p.x, 1e-9)
        assertEquals(0.0, p.z, 1e-9)
    }

    @Test
    fun boxesTurnTheOppositeWayInSceneAxes() {
        val box = Asset(
            "b", "Box", AssetCategory.BED,
            listOf(AssetPart(PartShape.BOX, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 0xFF000000L)),
        )
        assertEquals(-90.0, AssetLayout.drawParts(box, 90.0).single().rotationYDeg, 1e-9)
    }
}
