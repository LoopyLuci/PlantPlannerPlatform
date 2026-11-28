package org.plantplanner.survey.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EditHistoryTest {

    @Test
    fun aNewHistoryHasNothingToUndoOrRedo() {
        val history = EditHistory<Int>()
        assertFalse(history.canUndo)
        assertFalse(history.canRedo)
        assertNull(history.undo(0))
        assertNull(history.redo(0))
    }

    @Test
    fun undoReturnsTheStateFromBeforeTheLastEdit() {
        val history = EditHistory<Int>()
        history.record("Added point 2", before = 1)
        val step = history.undo(current = 2)!!
        assertEquals("Added point 2", step.label)
        assertEquals(1, step.state)
    }

    @Test
    fun redoReturnsTheStateFromAfterTheUndoneEdit() {
        val history = EditHistory<Int>()
        history.record("Added point 2", before = 1)
        history.undo(current = 2)
        val step = history.redo(current = 1)!!
        assertEquals("Added point 2", step.label)
        assertEquals(2, step.state)
    }

    @Test
    fun undoAndRedoCanRunAsOftenAsNeeded() {
        val history = EditHistory<Int>()
        history.record("a", before = 0)
        history.record("b", before = 1)
        history.record("c", before = 2)
        assertEquals(2, history.undo(current = 3)!!.state)
        assertEquals(1, history.undo(current = 2)!!.state)
        assertEquals(2, history.redo(current = 1)!!.state)
        assertEquals(3, history.redo(current = 2)!!.state)
        assertFalse(history.canRedo)
    }

    @Test
    fun aNewEditAfterUndoDropsTheRedoSteps() {
        val history = EditHistory<Int>()
        history.record("a", before = 0)
        history.undo(current = 1)
        assertTrue(history.canRedo)
        history.record("b", before = 0)
        assertFalse(history.canRedo)
        assertNull(history.redo(current = 1))
    }

    @Test
    fun theLabelsOfTheNextUndoAndRedoAreVisible() {
        val history = EditHistory<Int>()
        history.record("Placed raised bed", before = 0)
        history.record("Turned raised bed right 45°", before = 1)
        assertEquals("Turned raised bed right 45°", history.undo(current = 2)!!.label)
        assertEquals("Turned raised bed right 45°", history.redo(current = 1)!!.label)
    }

    @Test
    fun theOldestStepDropsOffOnceTheLimitIsReached() {
        val history = EditHistory<Int>(limit = 2)
        history.record("a", before = 0)
        history.record("b", before = 1)
        history.record("c", before = 2)
        assertEquals(2, history.undo(current = 3)!!.state)
        assertEquals(1, history.undo(current = 2)!!.state)
        assertNull(history.undo(current = 1))
    }

    @Test
    fun clearForgetsEverySteps() {
        val history = EditHistory<Int>()
        history.record("a", before = 0)
        history.undo(current = 1)
        history.record("b", before = 0)
        history.clear()
        assertFalse(history.canUndo)
        assertFalse(history.canRedo)
    }

    @Test(expected = IllegalArgumentException::class)
    fun aLimitBelowOneIsRefused() {
        EditHistory<Int>(limit = 0)
    }

    @Test
    fun undoCancelsAMoveThatIsWaitingForItsTarget() {
        assertTrue(undoCancelsMove(pendingMoveId = "herb-1"))
    }

    @Test
    fun undoStepsBackThroughHistoryWhenNoMoveIsWaiting() {
        assertFalse(undoCancelsMove(pendingMoveId = null))
    }
}
