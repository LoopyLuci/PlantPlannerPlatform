/**
 * Feedback from the survey window. It opens GitHub's new-issue page with the title, body and labels
 * filled in, as the Android app does, so no token is needed and the person reviews the report
 * before sending it. Pure, so it is unit-tested.
 */

export const REPO = 'LoopyLuci/PlantPlannerPlatform';

export type FeedbackKind = 'feature' | 'bug';

/** The kinds the form offers, in order. */
export const FEEDBACK_KINDS: readonly { id: FeedbackKind; label: string }[] = [
  { id: 'feature', label: 'Feature request' },
  { id: 'bug', label: 'Bug or error' },
];

export interface FeedbackDraft {
  kind: FeedbackKind;
  title: string;
  details: string;
}

export const MIN_TITLE = 8;
export const MAX_TITLE = 120;
export const MIN_DETAILS = 10;
/** Browsers and GitHub limit how long a prefilled link can be, so the body is cut to this. */
export const MAX_BODY = 3000;
/** Every report from the app carries this label, so triage can find them in one filter. */
export const APP_LABEL = 'from-app';

const KIND: Record<FeedbackKind, { prefix: string; label: string }> = {
  feature: { prefix: '[Feature]', label: 'enhancement' },
  bug: { prefix: '[Bug]', label: 'bug' },
};

/** The problems to show above the form. An empty list means the draft can be sent. */
export function validateFeedback(draft: FeedbackDraft): string[] {
  const problems: string[] = [];
  const title = draft.title.trim();
  if (title.length < MIN_TITLE) problems.push(`Give it a short title, at least ${MIN_TITLE} characters.`);
  if (title.length > MAX_TITLE) problems.push(`The title is longer than ${MAX_TITLE} characters.`);
  if (draft.details.trim().length < MIN_DETAILS) {
    problems.push(
      draft.kind === 'bug'
        ? `Describe what went wrong, at least ${MIN_DETAILS} characters.`
        : `Describe the idea, at least ${MIN_DETAILS} characters.`,
    );
  }
  return problems;
}

/** The GitHub new-issue link for a valid draft. `appVersion` and `browser` are added so a reviewer can reproduce the problem. */
export function feedbackUrl(draft: FeedbackDraft, appVersion: string, browser: string, repo: string = REPO): string {
  const kind = KIND[draft.kind];
  const title = `${kind.prefix} ${draft.title.trim()}`;
  const body = [
    draft.details.trim(),
    '',
    '---',
    `Sent from: Plant Survey in the web app, version ${appVersion}`,
    `Browser: ${browser}`,
  ].join('\n').slice(0, MAX_BODY);
  const params = new URLSearchParams({ title, body, labels: `${kind.label},${APP_LABEL}` });
  return `https://github.com/${repo}/issues/new?${params.toString()}`;
}
