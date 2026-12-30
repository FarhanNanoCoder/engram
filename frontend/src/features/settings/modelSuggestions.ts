/** Model ids listed after "Did you mean" in the server's unknown-model message. */
export function suggestedIds(message: string): string[] {
  const [, list = ''] = message.split('Did you mean');
  return (list.match(/[\w.-]+\/[\w.:-]+/g) ?? []).map((id) => id.replace(/[.:]+$/, ''));
}
