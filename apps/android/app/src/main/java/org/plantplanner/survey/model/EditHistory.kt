package org.plantplanner.survey.model

/** One change the person made. [state] is the state from before the change (on undo) or after it (on redo). */
data class EditStep<T>(val label: String, val state: T)

/**
 * Undo and redo for edits. Each edit is recorded with the state from before it. [undo] returns the
 * state to go back to and keeps the current state for [redo]. A new edit clears the redo stack. Once
 * [limit] steps are kept, the oldest one drops off. Pure, so it is unit tested without AR.
 */
class EditHistory<T>(private val limit: Int = DEFAULT_LIMIT) {

    private val undos = ArrayDeque<EditStep<T>>()
    private val redos = ArrayDeque<EditStep<T>>()

    init {
        require(limit >= 1) { "The history must keep at least one step" }
    }

    val canUndo: Boolean get() = undos.isNotEmpty()
    val canRedo: Boolean get() = redos.isNotEmpty()

    /** Records an edit that is about to happen. [before] is the state it starts from. */
    fun record(label: String, before: T) {
        undos.addLast(EditStep(label, before))
        trim(undos)
        redos.clear()
    }

    /** The step to go back to, or null when there is nothing to undo. [current] is kept so redo can return to it. */
    fun undo(current: T): EditStep<T>? {
        val step = undos.removeLastOrNull() ?: return null
        redos.addLast(EditStep(step.label, current))
        return step
    }

    /** The step to re-apply, or null when there is nothing to redo. [current] is kept so undo can return to it. */
    fun redo(current: T): EditStep<T>? {
        val step = redos.removeLastOrNull() ?: return null
        undos.addLast(EditStep(step.label, current))
        trim(undos)
        return step
    }

    /** Forgets every step. Used when the frame is set from outside the edits, for example by alignment. */
    fun clear() {
        undos.clear()
        redos.clear()
    }

    private fun trim(stack: ArrayDeque<EditStep<T>>) {
        while (stack.size > limit) stack.removeFirst()
    }

    companion object {
        const val DEFAULT_LIMIT = 100
    }
}

/**
 * Whether Undo cancels a move that waits for its target, rather than stepping back through the history.
 * Undo must not also revert the last edit while a move is open: the person asked to stop the move, not to
 * undo the turn before it. Pure, so it is unit tested without AR.
 */
fun undoCancelsMove(pendingMoveId: String?): Boolean = pendingMoveId != null
