/**
 * Turns ZAP and Nuclei results into the published Full report (decision 0205), without URLs, message text, evidence
 * or raw headers.
 */
import { nucleiFindings } from './nuclei.mjs';
import { reportText } from '../report-text.mjs';
import { isGeneration } from '../../release/checked-publication.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function zapFindings(report) {
  if (!Array.isArray(report.site) || !Array.isArray(report.insights)) throw Error('Missing ZAP results.');
  const findings = { learner: [], admin: [] };
  for (const [role, count] of [
    ['learner', 2],
    ['admin', 3],
    ['control', 1]
  ]) {
    const name = 'https://' + role + '.invalid';
    const total = report.insights.find((row) => row.key === 'insight.endpoint.total' && row.site === name);
    if (report.site.filter((site) => site['@name'] === name).length !== 1 || Number(total?.statistic) !== count)
      throw Error('Incomplete ZAP coverage for ' + role);
  }
  let control = false;
  for (const site of report.site) {
    const role = /^https:\/\/(learner|admin|control)\.invalid$/.exec(site['@name'])?.[1];
    if (!role || !Array.isArray(site.alerts)) throw Error('Unexpected ZAP site.');
    for (const { alertRef, riskcode, pluginid } of site.alerts) {
      if (role === 'control') {
        if (pluginid === '10038') control = true;
        continue;
      }
      if (!/^\d{1,8}(-\d{1,4})?$/.test(alertRef) || !/^[0-3]$/.test(riskcode)) throw Error('Unclassified ZAP finding.');
      findings[role].push({ rule: alertRef, risk: Number(riskcode) });
    }
  }
  if (!control) throw Error('ZAP missed the control response.');
  return findings;
}

// Keep URLs, message text, evidence and raw headers out of the published files.
const languages = {
  en: [
    'Staging',
    'Generation',
    'Learner',
    'Admin',
    'Response headers',
    'Rule',
    'Risk',
    'No findings',
    'Review required before release',
    'No High or Critical findings',
    'Informational',
    'Low',
    'Medium',
    'High',
    'Critical'
  ],
  'pt-BR': [
    'Homologação',
    'Geração',
    'Aluno',
    'Administração',
    'Cabeçalhos de resposta',
    'Regra',
    'Risco',
    'Nenhum problema encontrado',
    'Revisão necessária antes da publicação',
    'Nenhum risco alto ou crítico',
    'Informativo',
    'Baixo',
    'Médio',
    'Alto',
    'Crítico'
  ],
  es: [
    'Entorno de pruebas',
    'Generación',
    'Estudiante',
    'Administración',
    'Cabeceras de respuesta',
    'Regla',
    'Riesgo',
    'Sin incidencias',
    'Se requiere una revisión antes de publicar',
    'Sin riesgos altos ni críticos',
    'Informativo',
    'Bajo',
    'Medio',
    'Alto',
    'Crítico'
  ],
  fr: [
    'Préproduction',
    'Génération',
    'Apprenant',
    'Administration',
    'En-têtes de réponse',
    'Règle',
    'Risque',
    'Aucun problème détecté',
    'Vérification requise avant publication',
    'Aucun risque élevé ou critique',
    'Information',
    'Faible',
    'Modéré',
    'Élevé',
    'Critique'
  ]
};

export function publish(dir, generation, findings, tool = 'ZAP') {
  if (!['ZAP', 'Nuclei'].includes(tool)) throw Error('Unexpected report.');
  if (!isGeneration(generation)) throw Error('Missing staging generation.');
  let failed = false;
  for (const role of ['learner', 'admin']) {
    const rows = findings[role].toSorted((a, b) => b.risk - a.risk);
    const blocked = rows.some((row) => row.risk >= 3);
    if (blocked) failed = true;
    for (const [lang, words] of Object.entries(languages)) {
      const [site, build, learner, admin, subject, rule, risk, empty, stop, pass, ...levels] = words;
      const title = tool + ' · ' + (role === 'learner' ? learner : admin);
      const html = [
        '<!doctype html><html lang="',
        lang,
        '"><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>',
        reportText(title),
        '</title>',
        `<style>:root{color-scheme:light dark}body{font:1rem/1.5 system-ui;margin:min(2.5rem,8vw) auto;padding:0 min(1rem,4vw);max-width:40rem;overflow-wrap:anywhere}
header{font-size:.9rem;opacity:.8}th:first-child{width:56%}td:first-child{padding-right:.25rem}
h1{font-size:clamp(1.125rem,7vw,1.65rem);line-height:1.2;margin-bottom:.35rem}table{width:100%;font-size:.94rem;border-collapse:collapse}th,td{padding:.6rem 0;border-bottom:1px solid #8886;text-align:left}</style>`,
        '<header>Fluent · ',
        reportText(site),
        ' · ',
        reportText(build),
        ' ',
        reportText(generation),
        '</header><h1>',
        reportText(title),
        '</h1>',
        reportText(tool === 'ZAP' ? subject : 'Cache-Control'),
        '<p><strong>',
        reportText(rows.length ? (blocked ? stop : pass) : empty),
        '</strong></p>'
      ];
      if (rows.length) {
        html.push('<table><tr><th>', reportText(rule), '</th><th>', reportText(risk), '</th></tr>');
        for (const row of rows)
          html.push('<tr><td>', reportText(row.rule), '</td><td>', reportText(levels[row.risk]), '</td></tr>');
        html.push('</table>');
      }
      html.push('</html>');
      mkdirSync(join(dir, lang), { recursive: true });
      writeFileSync(join(dir, lang, tool.toLowerCase() + '-' + role + '.html'), html.join(''));
    }
  }
  return failed;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dir = join(process.env.RUNNER_TEMP, 'fluent-staging');
  const read = (file) => readFileSync(join(dir, file), 'utf8');
  const tool = process.argv[2];
  const findings = tool === 'Nuclei' ? nucleiFindings(read('nuclei.jsonl')) : zapFindings(JSON.parse(read('zap.json')));
  if (publish(join(dir, 'reports'), JSON.parse(read('responses.har')).log.comment, findings, tool)) {
    console.error('High or Critical findings on staging. Review the HTML reports.');
    process.exitCode = 1;
  }
}
