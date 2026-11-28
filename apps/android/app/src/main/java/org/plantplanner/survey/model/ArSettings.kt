package org.plantplanner.survey.model

/** How the AR editor behaves. Kept on this device only. */
data class ArSettings(
    /** Degrees a selected object turns per Turn button press. One of [TURN_STEPS_DEG]. */
    val turnStepDeg: Double = DEFAULT_TURN_STEP_DEG,
    /** When on, a plant tapped inside a pot or bed goes into it. When off, every object goes where it is tapped. */
    val snapPlants: Boolean = true,
) {
    companion object {
        const val DEFAULT_TURN_STEP_DEG = 45.0

        /** The turn steps the settings offer, in degrees. */
        val TURN_STEPS_DEG: List<Double> = listOf(15.0, 45.0, 90.0)

        /** [deg] when it is a step the settings offer, otherwise the default. Guards against a stale or edited value. */
        fun validTurnStep(deg: Double): Double = if (deg in TURN_STEPS_DEG) deg else DEFAULT_TURN_STEP_DEG
    }
}
