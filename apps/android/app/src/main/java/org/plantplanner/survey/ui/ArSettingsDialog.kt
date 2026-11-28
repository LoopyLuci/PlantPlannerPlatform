package org.plantplanner.survey.ui

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.plantplanner.survey.model.ArSettings

/** Reads and writes the AR settings in this app's private storage. */
object ArSettingsStore {
    private const val PREFS = "ar_settings"
    private const val KEY_TURN_STEP = "turnStepDeg"
    private const val KEY_SNAP = "snapPlants"

    fun load(context: Context): ArSettings {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return ArSettings(
            turnStepDeg = ArSettings.validTurnStep(
                prefs.getFloat(KEY_TURN_STEP, ArSettings.DEFAULT_TURN_STEP_DEG.toFloat()).toDouble(),
            ),
            snapPlants = prefs.getBoolean(KEY_SNAP, true),
        )
    }

    fun save(context: Context, settings: ArSettings) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putFloat(KEY_TURN_STEP, settings.turnStepDeg.toFloat())
            .putBoolean(KEY_SNAP, settings.snapPlants)
            .apply()
    }
}

/** The AR settings: the turn step and whether plants snap into pots and beds. Changes apply at once. */
@Composable
fun ArSettingsDialog(settings: ArSettings, onChange: (ArSettings) -> Unit, onClose: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("AR settings") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Turn step", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "How far a selected object turns on each Turn press.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ArSettings.TURN_STEPS_DEG.forEach { step ->
                            FilterChip(
                                selected = settings.turnStepDeg == step,
                                onClick = { onChange(settings.copy(turnStepDeg = step)) },
                                label = { Text("${step.toInt()}°") },
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("Snap plants into pots and beds", style = MaterialTheme.typography.titleSmall)
                        Text(
                            "When off, a plant goes where you tap, even inside a pot.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Switch(
                        checked = settings.snapPlants,
                        onCheckedChange = { onChange(settings.copy(snapPlants = it)) },
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose) { Text("Done") } },
    )
}
