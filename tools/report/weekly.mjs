// Uzmini Cenu weekly owner report — see core.mjs. Numbers come from public.weekly_stats().
import { runReport } from './core.mjs';
const MODES = { solo: 'Free play', streak: 'Streak', daily: 'Daily challenge', duel: 'Duels', room: 'Rooms' };
await runReport({
  name: 'Uzmini Cenu', appId: '6816056345', sku: 'uzmini-cenu-ios', tint: '#fdf1e2',
  people: 'players', peopleCap: 'Players', countLabel: 'Guesses',
  activeKey: 'active_week', newKey: 'players_new', totalKey: 'players_total',
  footnote: 'Players = people who made at least one guess that day (Riga time).',
  sections: ({ row, p }) => `<h3 style="margin:20px 0 6px">Players</h3><table style="font-size:14px">
${row('Played on 2+ days', p.returning)}${row('Guesses', p.guesses)}
${row('Guesses by mode', Object.entries(p.guesses_by_mode ?? {}).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${MODES[m] ?? m} ${n}`).join(', ') || '–')}
${row('Daily challenges finished', p.daily_challenges)}${row('Average / best daily score', `${p.avg_daily ?? '–'} / ${p.best_daily ?? '–'}`)}
${row('Duels started / finished', `${p.duels_started} / ${p.duels_finished}`)}${row('Rooms played', p.rooms_played)}
${row('New friendships', p.friendships_new)}${row('Premium players (all time)', p.premium)}${row('Devices with notifications', p.push_devices)}
${row('Bug reports & ideas', p.feedback)}</table>`,
});
