/* ================= 轻量 Agent Harness（本地只读诊断） ================= */
import { h, badge, toastOk, toastErr } from './ui.js';
import { state, api } from './state.js';

const TOOLS = {
  system: {
    label: '系统信息', desc: '读取 CPU / 内存 / 平台',
    run: () => api('/api/system'),
  },
  java: {
    label: 'Java 环境', desc: '查找已安装 Java',
    run: () => api('/api/java'),
  },
  instances: {
    label: '启动项', desc: '读取实例与版本',
    run: () => api('/api/instances'),
  },
  logs: {
    label: '日志', desc: '读取最近错误',
    run: async () => {
      const r = await api('/api/logs/file?tail=200').catch(() => api('/api/logs'));
      return { lines: (r.lines || []).slice(-60) };
    },
  },
  network: {
    label: '网络', desc: '检查本地服务与联网状态',
    run: async () => {
      let health = false;
      try { health = !!(await api('/api/health')); } catch { health = false; }
      return { online: navigator.onLine !== false, health };
    },
  },
  mods: {
    label: '模组搜索', desc: '验证 Modrinth / CurseForge 连接',
    run: async () => {
      const r = await api('/api/mods/search?query=sodium&limit=1&type=mod');
      return { hitCount: (r.hits || []).length, total: r.total_hits || 0 };
    },
  },
};

const ALLOWED = new Set(Object.keys(TOOLS));
const MAX_STEPS = 8;

function planFor(text) {
  const t = String(text || '');
  const plan = [];
  if (/网络|联网|连不上|搜索/.test(t)) plan.push('network');
  if (/java|内存|配置|环境/i.test(t)) plan.push('system', 'java');
  if (/启动|失败|崩溃|错误|日志|报错/.test(t)) plan.push('system', 'instances', 'java', 'logs');
  if (/模组|mod|整合包/i.test(t)) plan.push('mods');
  if (!plan.length) plan.push('system', 'instances', 'java');
  return [...new Set(plan)].slice(0, MAX_STEPS);
}

function summarize(tool, data) {
  if (tool === 'system') {
    const mem = data?.totalMem ? (data.totalMem / 1073741824).toFixed(1) + ' GB' : '未知';
    return `${data?.platform || '?'} / ${data?.arch || '?'} · ${data?.cpus || '?'} 核 · 内存 ${mem}`;
  }
  if (tool === 'java') {
    const list = data?.javas || data?.items || (Array.isArray(data) ? data : []);
    return list.length ? `发现 ${list.length} 个 Java：${list.slice(0, 3).map((j) => j.version || j.major || j.path || 'Java').join('、')}` : '没有发现可用 Java';
  }
  if (tool === 'instances') {
    const list = data?.instances || [];
    const ready = list.filter((i) => i.versionId);
    return `共 ${list.length} 个实例，其中 ${ready.length} 个已选择游戏版本${ready.length ? '：' + ready.slice(0, 4).map((i) => i.name).join('、') : ''}`;
  }
  if (tool === 'logs') {
    const lines = data?.lines || [];
    const errors = lines.filter((l) => /error|exception|failed|失败|错误/i.test(typeof l === 'string' ? l : JSON.stringify(l)));
    return `读取 ${lines.length} 行日志，发现 ${errors.length} 条错误/异常`;
  }
  if (tool === 'network') {
    return `浏览器在线：${data?.online ? '是' : '否'} · 本地服务：${data?.health ? '正常' : '异常'}`;
  }
  if (tool === 'mods') return `Modrinth 搜索返回 ${data?.hitCount ?? 0} 条（总计 ${data?.total ?? 0}）`;
  return '完成';
}

export function agentHarnessPanel() {
  const audit = (() => { try { return JSON.parse(localStorage.getItem('aplish.agent.audit') || '[]'); } catch { return []; } })();
  const trace = h('div', { class: 'agent-trace' }, h('span', { class: 'hint' }, '等待运行。所有工具默认只读，不会执行 Shell 或修改文件。'));
  const report = h('div', { class: 'agent-report' });
  const input = h('input', {
    class: 'input grow', placeholder: '例如：启动失败帮我看看 / 检查网络 / 看看 Java 和内存',
    onkeydown: (e) => { if (e.key === 'Enter') run(); },
  });
  let running = false;
  const addTrace = (tool, status, text) => {
    trace.append(h('div', { class: `agent-step ${status}` }, [
      h('span', { class: 'agent-step-dot' }),
      h('strong', {}, tool ? TOOLS[tool]?.label || tool : '规划'),
      h('span', { class: 'grow' }, text || ''),
    ]));
  };
  const run = async () => {
    if (running) return;
    running = true;
    trace.replaceChildren();
    report.replaceChildren();
    try {
      const text = input.value.trim() || '启动失败帮我看看';
      const plan = planFor(text);
      addTrace('', 'ok', `解析问题 → 计划 ${plan.length} 个只读步骤：${plan.map((p) => TOOLS[p].label).join(' → ')}`);
      const results = {};
      for (const tool of plan) {
        if (!ALLOWED.has(tool)) continue;
        if (typeof navigator !== 'undefined' && navigator.onLine === false && (tool === 'mods' || tool === 'logs')) {
          addTrace(tool, 'warn', '网络暂不可使用，跳过');
          continue;
        }
        addTrace(tool, 'run', TOOLS[tool].desc + '…');
        await new Promise((r) => setTimeout(r, 120));
        try {
          const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('工具超时（8 秒）')), 8000));
          const data = await Promise.race([TOOLS[tool].run(), timeout]);
          results[tool] = data;
          addTrace(tool, 'ok', summarize(tool, data));
        } catch (e) {
          addTrace(tool, 'err', '读取失败：' + e.message);
        }
      }
      const findings = [];
      if (results.system) findings.push(summarize('system', results.system));
      if (results.java) findings.push(summarize('java', results.java));
      if (results.instances) findings.push(summarize('instances', results.instances));
      if (results.network) findings.push(summarize('network', results.network));
      if (results.logs) findings.push(summarize('logs', results.logs));
      if (results.mods) findings.push(summarize('mods', results.mods));
      const tips = [];
      if (results.java && /没有发现/.test(summarize('java', results.java))) tips.push('安装 Java 21，或在「设置 → Java 与内存」手动指定 java.exe。');
      if (results.instances && /其中 0 个/.test(summarize('instances', results.instances))) tips.push('先到「下载」安装一个游戏版本，或给现有实例选择版本。');
      if (results.network && (!results.network.online || !results.network.health)) tips.push('网络暂不可使用或本地服务异常，请检查网络后重试。');
      if (results.logs && /发现 [1-9]\d* 条错误/.test(summarize('logs', results.logs))) tips.push('日志里有错误/异常，建议打开「日志」页查看最近的 exception。');
      if (!tips.length) tips.push('当前只读检查没有发现明显阻塞；如仍无法启动，可以到「日志」页复制完整报错。');
      report.append(
        h('div', { class: 'agent-report-title' }, '诊断结论'),
        h('ul', { class: 'agent-findings' }, findings.map((x) => h('li', {}, x))),
        h('div', { class: 'agent-tips' }, tips.map((x) => h('div', {}, '• ' + x))),
        h('div', { class: 'hint', style: { marginTop: '8px' } }, '只读诊断完成；没有任何命令被自动执行。需要修改配置时再手动点对应设置。'),
      );
      const newAudit = [...audit.slice(-19), { at: Date.now(), input: text, plan, findings }];
      try { localStorage.setItem('aplish.agent.audit', JSON.stringify(newAudit)); } catch { /* ignore */ }
      toastOk('Agent 诊断完成', `执行 ${plan.length} 个只读工具`);
    } finally { running = false; }
  };
  const quick = (text) => h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { input.value = text; run(); } }, text);
  return h('div', { class: 'panel agent-panel' }, [
    h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, [
      h('div', { class: 'panel-title' }, '轻量 Agent Harness'),
      badge('本地诊断 · 只读', 'accent'),
      badge('无需 API Key', 'violet'),
    ]),
    h('div', { class: 'hint', style: { marginTop: '5px' } }, '白名单工具循环：规划 → 调用工具 → 汇总建议。只读取本地状态/日志/Java，不执行 Shell、不修改文件、不发送隐私数据。'),
    h('div', { class: 'row agent-quick', style: { gap: '6px', flexWrap: 'wrap', marginTop: '9px' } }, [
      quick('启动失败帮我看看'), quick('检查网络'), quick('检查 Java 和内存'), quick('模组搜索测试'),
    ]),
    h('div', { class: 'row', style: { gap: '7px', marginTop: '8px' } }, [
      input, h('button', { class: 'btn btn-primary', onclick: run }, '运行诊断'),
    ]),
    trace, report,
  ]);
}
