/**
 * Undo and redo for survey edits. Each edit is recorded with the state from before it. A new edit
 * clears the redo stack. Once `limit` steps are kept, the oldest drops off. A port of the Android
 * app's EditHistory. Pure.
 */

export interface EditStep<T> {
  label: string;
  state: T;
}

export const DEFAULT_HISTORY_LIMIT = 100;

export class EditHistory<T> {
  private undos: EditStep<T>[] = [];
  private redos: EditStep<T>[] = [];

  constructor(private readonly limit: number = DEFAULT_HISTORY_LIMIT) {
    if (limit < 1) throw new Error('The history must keep at least one step');
  }

  get canUndo(): boolean {
    return this.undos.length > 0;
  }

  get canRedo(): boolean {
    return this.redos.length > 0;
  }

  /** The label of the step an undo would revert, or null. */
  get undoLabel(): string | null {
    return this.undos.length ? this.undos[this.undos.length - 1].label : null;
  }

  /** The label of the step a redo would re-apply, or null. */
  get redoLabel(): string | null {
    return this.redos.length ? this.redos[this.redos.length - 1].label : null;
  }

  /** Records an edit that is about to happen. `before` is the state it starts from. */
  record(label: string, before: T): void {
    this.undos.push({ label, state: before });
    this.trim(this.undos);
    this.redos = [];
  }

  /** The step to go back to, or null. `current` is kept so redo can return to it. */
  undo(current: T): EditStep<T> | null {
    const step = this.undos.pop();
    if (!step) return null;
    this.redos.push({ label: step.label, state: current });
    return step;
  }

  /** The step to re-apply, or null. `current` is kept so undo can return to it. */
  redo(current: T): EditStep<T> | null {
    const step = this.redos.pop();
    if (!step) return null;
    this.undos.push({ label: step.label, state: current });
    this.trim(this.undos);
    return step;
  }

  /** Forgets every step. Used when a site is opened or replaced from outside the edits. */
  clear(): void {
    this.undos = [];
    this.redos = [];
  }

  private trim(stack: EditStep<T>[]): void {
    while (stack.length > this.limit) stack.shift();
  }
}
