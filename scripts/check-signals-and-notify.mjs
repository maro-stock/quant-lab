import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const SNAPSHOT_PATH = path.join(ROOT, 'public', 'data', 'fear-greed-snapshot.json');
const STATE_PATH = path.join(ROOT, 'public', 'data', 'signal-state.json');
const PAGE_URL = 'https://maro-stock.github.io/quant-lab/fear-greed-signals/#vix';

const ENTRY_VIX = 35;
const EXIT_VIX = 20;
const EXIT_RATIO = 0.9;

function loadState() {
  if (fs.existsSync(STATE_PATH)) {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  }
  return {
    updatedAt: null,
    lastCheckedDate: null,
    vix: {
      inBuyMode: false,
      lastTriggerDate: null,
      lastTriggerValue: null,
      lastRestoreDate: null,
      lastRestoreValue: null,
    },
    history: [],
  };
}

function buildHtmlEmail({ badge, title, lead, vix, vix3m, ratio, latestDate, actions }) {
  const ratioText = ratio !== null ? ratio.toFixed(3) : '-';
  const vix3mText = vix3m !== null ? vix3m.toFixed(2) : '-';
  const actionRows = actions
    .map((a) => `<li style="margin:6px 0;line-height:1.6;"><strong>${a.label}</strong>: ${a.text}</li>`)
    .join('');

  return `<!doctype html>
<html lang="ko">
<body style="margin:0;padding:24px;background:#0b0f19;color:#e2e8f0;font-family:'Malgun Gothic',Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#111726;border:1px solid #1f2a40;border-radius:16px;padding:24px;">
    <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#1e293b;color:#f8fafc;font-size:12px;font-weight:700;">
      ${badge}
    </div>
    <h1 style="margin:12px 0 8px;font-size:20px;color:#ffffff;">${title}</h1>
    <p style="margin:0 0 18px;font-size:14px;color:#cbd5e1;line-height:1.6;">${lead}</p>

    <table style="width:100%;border-collapse:collapse;background:#0b101d;border-radius:12px;overflow:hidden;margin-bottom:18px;">
      <tr>
        <td style="padding:12px;text-align:center;border-right:1px solid #1e293b;">
          <div style="font-size:11px;color:#94a3b8;">VIX (30일)</div>
          <div style="font-size:20px;font-weight:800;color:#ffffff;margin-top:4px;">${vix.toFixed(2)}</div>
        </td>
        <td style="padding:12px;text-align:center;border-right:1px solid #1e293b;">
          <div style="font-size:11px;color:#94a3b8;">VIX3M (3개월)</div>
          <div style="font-size:20px;font-weight:800;color:#e2e8f0;margin-top:4px;">${vix3mText}</div>
        </td>
        <td style="padding:12px;text-align:center;">
          <div style="font-size:11px;color:#94a3b8;">VIX / VIX3M</div>
          <div style="font-size:20px;font-weight:800;color:#38bdf8;margin-top:4px;">${ratioText}</div>
        </td>
      </tr>
    </table>

    <div style="background:#0b101d;border-radius:12px;padding:14px 18px;margin-bottom:18px;">
      <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:6px;">계좌별 체크 행동 (${latestDate} 미국 마감 기준)</div>
      <ul style="margin:0;padding-left:18px;font-size:13px;color:#e2e8f0;">
        ${actionRows}
      </ul>
    </div>

    <a href="${PAGE_URL}" style="display:inline-block;padding:10px 18px;background:#0ea5e9;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:700;">
      공포탐욕 신호등 페이지 열기 →
    </a>
    <p style="margin:18px 0 0;font-size:11px;color:#64748b;">
      기준 규칙: 진입 VIX ≥ ${ENTRY_VIX} / 원복 VIX ≤ ${EXIT_VIX} &amp; VIX/VIX3M ≤ ${EXIT_RATIO} (t일 미국 종가 확인 → 익일 체결)
    </p>
  </div>
</body>
</html>`;
}

function setGhOutput(key, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (!outFile) return;
  const safe = String(value).replace(/\r?\n/g, ' ');
  fs.appendFileSync(outFile, `${key}=${safe}\n`, 'utf8');
}

function main() {
  const snap = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const state = loadState();
  const forceTest = String(process.env.FORCE_TEST_EMAIL || '').toLowerCase() === 'true';

  const { latestDate } = snap;
  const { value: vix, vix3m, ratio, lightLabel } = snap.vix;

  let shouldSend = false;
  let eventType = 'NONE';
  let subject = '';
  let htmlBody = '';

  const isBuyCondition = vix >= ENTRY_VIX;
  const isRestoreCondition = vix <= EXIT_VIX && (ratio === null || ratio <= EXIT_RATIO);

  if (!state.vix.inBuyMode && isBuyCondition) {
    eventType = 'BUY_TRIGGER';
    shouldSend = true;
    state.vix.inBuyMode = true;
    state.vix.lastTriggerDate = latestDate;
    state.vix.lastTriggerValue = vix;
    state.history.push({ date: latestDate, event: 'BUY_TRIGGER', vix, vix3m, ratio });

    subject = `🔴 [VIX 매수 신호 발동] VIX ${vix.toFixed(2)} (≥ 35) — 연금저축·ISA 확인`;
    htmlBody = buildHtmlEmail({
      badge: '🔴 빨간불 · 예외 매수 발동',
      title: `VIX ${vix.toFixed(2)} 돌파 — 예외 매수 조건 충족`,
      lead: '미국 정규장 마감 기준 VIX가 35를 넘어 예외 매수 신호가 켜졌음. (금은 절대 팔지 않음)',
      vix,
      vix3m,
      ratio,
      latestDate,
      actions: [
        { label: '연금저축 (적용 추천)', text: '금 10% 유지 · 미국배당 20% → 나스닥100 전환 (90:0:10)' },
        { label: '중개형 ISA (효과 미미 · 선택)', text: '1~2년차만 금 20% 유지 · CD 20% → 나스닥 전환 (3년차 신규 발동 금지)' },
      ],
    });
  } else if (state.vix.inBuyMode && isRestoreCondition) {
    eventType = 'RESTORE';
    shouldSend = true;
    state.vix.inBuyMode = false;
    state.vix.lastRestoreDate = latestDate;
    state.vix.lastRestoreValue = vix;
    state.history.push({ date: latestDate, event: 'RESTORE', vix, vix3m, ratio });

    subject = `🟢 [VIX 원복 신호] VIX ${vix.toFixed(2)} · 비율 ${ratio !== null ? ratio.toFixed(2) : '-'} — 원래 비중 복귀`;
    htmlBody = buildHtmlEmail({
      badge: '🟢 초록불 · 원복 조건 충족',
      title: `VIX ${vix.toFixed(2)} 안정화 — 원래 비율로 복귀 시점`,
      lead: 'VIX ≤ 20 및 VIX/VIX3M ≤ 0.90 조건을 모두 만족해 공포 구간이 종료됨.',
      vix,
      vix3m,
      ratio,
      latestDate,
      actions: [
        { label: '연금저축', text: '기본 비율(나스닥 70 : 미국배당 20 : 금 10)로 원복' },
        { label: '중개형 ISA', text: '예외 진입 상태였다면 기본 비율(나스닥 60 : 금 20 : CD 20)로 원복' },
      ],
    });
  } else if (forceTest) {
    eventType = 'TEST';
    shouldSend = true;
    subject = `🧪 [테스트] 공포탐욕 신호등 현재 상태: ${lightLabel} (VIX ${vix.toFixed(2)})`;
    htmlBody = buildHtmlEmail({
      badge: '🧪 수동 테스트 알림',
      title: `현재 신호등 상태: ${lightLabel}`,
      lead: '이메일 알림 연동이 정상 작동하는지 확인하기 위한 테스트 메일임. (신호등 상태 값은 변경되지 않음)',
      vix,
      vix3m,
      ratio,
      latestDate,
      actions: [
        { label: '현재 진입 여부', text: state.vix.inBuyMode ? '예외 매수 진입 중 (초록불 원복 대기)' : '평시 기본 비율 유지 중 (빨간불 대기)' },
        { label: '실제 발송 조건', text: '평시 → VIX ≥ 35 최초 돌파 시 / 진입 중 → VIX ≤ 20 & 비율 ≤ 0.90 복귀 시' },
      ],
    });
  }

  state.updatedAt = new Date().toISOString();
  state.lastCheckedDate = latestDate;
  if (!forceTest) {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n', 'utf8');
  }

  const bodyFile = path.join(os.tmpdir(), 'quant-lab-signal-email.html');
  if (shouldSend) {
    fs.writeFileSync(bodyFile, htmlBody, 'utf8');
  }

  setGhOutput('should_send', shouldSend ? 'true' : 'false');
  setGhOutput('event_type', eventType);
  setGhOutput('subject', subject);
  setGhOutput('body_file', bodyFile);

  console.log(
    `[Signal Check] date=${latestDate} VIX=${vix} VIX3M=${vix3m} ratio=${ratio} | inBuyMode=${state.vix.inBuyMode} | event=${eventType} | send=${shouldSend}`,
  );
}

main();
