package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ArSettingsTest {

    @Test
    fun theDefaultsAreFortyFiveDegreesAndSnapOn() {
        val settings = ArSettings()
        assertEquals(45.0, settings.turnStepDeg, 1e-9)
        assertTrue(settings.snapPlants)
    }

    @Test
    fun everyOfferedTurnStepIsKept() {
        for (step in ArSettings.TURN_STEPS_DEG) {
            assertEquals(step, ArSettings.validTurnStep(step), 1e-9)
        }
    }

    @Test
    fun aTurnStepTheSettingsDoNotOfferFallsBackToTheDefault() {
        assertEquals(45.0, ArSettings.validTurnStep(30.0), 1e-9)
        assertEquals(45.0, ArSettings.validTurnStep(-90.0), 1e-9)
        assertEquals(45.0, ArSettings.validTurnStep(Double.NaN), 1e-9)
    }

    @Test
    fun theOfferedTurnStepsAreFifteenFortyFiveAndNinety() {
        assertEquals(listOf(15.0, 45.0, 90.0), ArSettings.TURN_STEPS_DEG)
    }
}
