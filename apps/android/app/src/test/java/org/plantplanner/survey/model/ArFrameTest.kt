package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

class ArFrameTest {

    private val origin = ArCapture.WorldPoint(1.0, 0.2, 3.0)

    @Test
    fun siteToWorldAndBackAreInverses() {
        val frame = ArFrame(origin, yawRad = 0.7)
        val world = frame.toWorld(east = 2.0, north = -1.5, up = 0.4)
        val site = frame.toSite(world)
        assertEquals(2.0, site.east, 1e-9)
        assertEquals(-1.5, site.north, 1e-9)
        assertEquals(0.4, site.up, 1e-9)
    }

    @Test
    fun aZeroYawFrameMatchesTheStartHeadingMapping() {
        val world = ArFrame(origin, 0.0).toWorld(east = 0.0, north = 2.0, up = 0.0)
        assertEquals(1.0, world.x, 1e-9)
        assertEquals(1.0, world.z, 1e-9)
    }

    @Test
    fun alignedFrameMovesTheSecondPointOntoTheSecondTap() {
        // The site's second point is 3 m north of the origin. In this session it was tapped 3 m east,
        // so the site has been turned 90 degrees clockwise.
        val secondSite = ArCapture.SitePosition(east = 0.0, north = 3.0, up = 0.0)
        val secondTap = ArCapture.WorldPoint(origin.x + 3.0, origin.y, origin.z)
        val frame = ArFrame.aligned(origin, secondTap, secondSite)
        assertEquals(PI / 2, frame.yawRad, 1e-9)
        val placed = frame.toWorld(secondSite.east, secondSite.north, secondSite.up)
        assertEquals(secondTap.x, placed.x, 1e-9)
        assertEquals(secondTap.z, placed.z, 1e-9)
    }

    @Test
    fun alignedFrameWorksForAnyTurn() {
        val turn = 2.1
        val secondSite = ArCapture.SitePosition(east = 1.2, north = 2.0, up = 0.0)
        // Where the second point would be if the site had been turned by [turn] radians.
        val e = secondSite.east
        val m = -secondSite.north
        val secondTap = ArCapture.WorldPoint(
            origin.x + cos(turn) * e - sin(turn) * m,
            origin.y,
            origin.z + sin(turn) * e + cos(turn) * m,
        )
        val frame = ArFrame.aligned(origin, secondTap, secondSite)
        assertEquals(turn, frame.yawRad, 1e-9)
    }

    @Test
    fun withoutASecondPointTheHeadingIsTheStartHeading() {
        assertEquals(0.0, ArFrame.aligned(origin, origin, null).yawRad, 1e-12)
    }
}
