export const projectDescriptionLimit = 500;
export const tracks = [
  {
    id: 'exchange',
    name: 'Crypto exchanges',
    focuses: ['Usability and costs', 'Security', 'Data agent'],
  },
  {
    id: 'wallet',
    name: 'Software wallets',
    focuses: [
      'Security',
      'Usability, features and pilot',
      'Scope, provider list and data agent',
    ],
  },
  {
    id: 'tax',
    name: 'Crypto tax tools',
    focuses: ['Costs and calculator', 'Sample dataset test', 'Data agent'],
  },
] as const;
export const focuses = {
  ...Object.fromEntries(
    tracks.map((t) => [t.id + '-own', t.name + ' · Own topic']),
  ),
  ...Object.fromEntries(
    tracks.flatMap((t) =>
      t.focuses.map((name, i) => [
        `${t.id}-${'ABC'[i]}`,
        `${t.name} · ${'ABC'[i]} · ${name}`,
      ]),
    ),
  ),
};
export function commitCutoff(deadline: Date) {
  // The organizer closed the commit window early for this event deadline.
  if (deadline.getTime() === Date.parse('2026-11-28T16:03:00Z'))
    return new Date('2026-11-28T16:05:02Z');
  return new Date(deadline.getTime() + 5 * 60_000);
}
export const ownTopicLimit = 200;
export function focusLabel(focus: string, ownTopic: string | null) {
  const label = focuses[focus];
  return ownTopic && focus.endsWith('-own') ? `${label} · ${ownTopic}` : label;
}
export function eventDate(date: string | Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).formatToParts(new Date(date));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value;
  return `${value('day')} ${value('month')} at ${value('hour')}:${value('minute')} ${value('timeZoneName')}`;
}
