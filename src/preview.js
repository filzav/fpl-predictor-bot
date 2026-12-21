import 'dotenv/config';
import {
  analyzeManagerTeam,
  getCaptainPicks,
  getTopPredictions,
} from './service.js';
import {
  formatCaptainPicks,
  formatChipRecommendations,
  formatFormationRecommendation,
  formatMyTeamOverview,
  formatTopPredictions,
  formatTransferRecommendations,
} from './formatters.js';

function stripHtml(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

async function main() {
  const teamIdArg = process.argv[2] ? Number(process.argv[2]) : null;

  console.log('⏳ Mengambil data live dari Official FPL API...\n');

  const top = await getTopPredictions('ALL', 5);
  console.log(stripHtml(formatTopPredictions(top)));
  console.log('\n' + '─'.repeat(55) + '\n');

  const caps = await getCaptainPicks();
  console.log(stripHtml(formatCaptainPicks(caps)));

  if (teamIdArg && Number.isInteger(teamIdArg)) {
    console.log('\n' + '─'.repeat(55) + '\n');
    console.log(`⏳ Menganalisis Team ID ${teamIdArg}...\n`);
    const analysis = await analyzeManagerTeam(teamIdArg);
    console.log(stripHtml(formatMyTeamOverview(analysis)));
    console.log('\n' + '─'.repeat(55) + '\n');
    console.log(stripHtml(formatFormationRecommendation(analysis)));
    console.log('\n' + '─'.repeat(55) + '\n');
    console.log(stripHtml(formatTransferRecommendations(analysis)));
    console.log('\n' + '─'.repeat(55) + '\n');
    console.log(stripHtml(formatChipRecommendations(analysis)));
  } else {
    console.log(
      '\n💡 Tip: Jalankan `npm run preview -- <TEAM_ID>` untuk melihat simulasi analisis tim kamu di terminal!'
    );
  }
}

main().catch((err) => {
  console.error('❌ Preview gagal:', err.message);
  process.exit(1);
});
