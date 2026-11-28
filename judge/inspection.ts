export const inspectionPasses = {
  inspect: [
    'Map the repository from its inventory, including any wrapper directory. Read the brief, usage instructions and primary artifact. Identify the participant’s actual claim and the applicable guide requirements.',
    'Reproduce the documented user journey or worked example from its entry point. Run a supplied offline test suite when available. For a document or spreadsheet, walk through the cited example with its inputs. Record expected and observed results.',
    'Trace a material result through its inputs, implementation or reasoning to its output. Derive the expected result independently from the specification, rules or source evidence.',
    'Design a new case which could falsify the main claim. Use ordinary domain inputs absent from the supplied examples, including exact thresholds or changes of category if relevant. For conceptual work, examine a counterexample or change one assumption.',
    'Check usefulness and reproducibility from a reader’s perspective. Compare the delivered report, table, slides or instructions with the underlying evidence. Look for support for any efficiency claim and identify meaningful gaps.',
  ],
  crosscheck: [
    'Independently verify the most consequential correctness finding with a new input or different source. Predict the expected result before inspecting the output. Report both values or the specific agreement or contradiction.',
    'Test a second failure mode or corroborate another artifact. For example, compare multiple rows of a published table to independent calculations, or trace a recommendation to its cited evidence. Pick a different question from the preceding cross-check.',
    'Challenge the provisional assessment. Try the strongest competing explanation, verify the scope of any defect, or check an untested limitation. Use contrasting cases to distinguish a general failure from a narrow exception. For conceptual work, cross-check a second claim or assumption.',
  ],
} as const;

export type InspectionPhase = keyof typeof inspectionPasses;

export function roundPrefix(phase: InspectionPhase, turn: number) {
  return (phase === 'inspect' ? 'I' : 'V') + String(turn).padStart(2, '0') + '-';
}

export function missingPasses(evidence: { ref: string }[]) {
  return (['inspect', 'crosscheck'] as const).flatMap((phase) =>
    inspectionPasses[phase].flatMap((_, index) => {
      const prefix = roundPrefix(phase, index + 1);
      return evidence.some((item) => item.ref.startsWith(prefix)) ? [] : [prefix.slice(0, -1)];
    }),
  );
}

// Preserve the exit line as well as failure summaries, which often appear at the end.
export function evidenceExcerpt(text: string, limit: number) {
  if (text.length <= limit) return text;
  const gap = '\n[… excerpt …]\n';
  const head = Math.ceil((limit - gap.length) / 2);
  return text.slice(0, head) + gap + text.slice(-(limit - gap.length - head));
}

export const inspectionMethod =
  'Use the pass objective as an inspection method, not a new scoring criterion. Adapt it to code, spreadsheets, research or conceptual submissions. Use safe offline functional checks and synthetic data. Start from the actual paths in the inventory. Keep each test invocation separate from follow-up calculations so its exit status is preserved. For independent checks, derive expectations from the stated rule or an independent source, not from the submitted implementation. Emit compact labeled expected/actual results. Prioritize distinct claims and new evidence; repeat a command only to resolve a specific uncertainty. If a test is infeasible, inspect a concrete artifact to establish why and document the limitation. Do not infer a failure from missing infrastructure.';
