/* 小鱼 · 轻量 Agent Harness 页面 */
import { h, badge, toastOk } from '../ui.js';
import { agentHarnessPanel } from '../agent.js';

export default {
  async render(el) {
    el.innerHTML = '';
    el.append(h('div', { class: 'home xiaoyu-page' }, [
      h('div', { class: 'panel xiaoyu-hero' }, [
        h('img', { class: 'xiaoyu-hero-avatar', src: '/assets/agent/xiaoyu.jpg', alt: '小鱼的头像' }),
        h('div', { class: 'xiaoyu-hero-text' }, [
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, [
            h('div', { class: 'panel-title' }, '小鱼'),
            badge('AI 审查小助手', 'accent'),
            badge('本地只读', 'violet'),
          ]),
          h('div', { class: 'hint', style: { marginTop: '5px', lineHeight: '1.65' } },
            '我是住在启动器里的小鱼。可以帮你检查启动环境、Java/内存、实例、网络、日志和模组搜索。所有工具默认只读，不执行 Shell、不修改文件。'),
        ]),
        h('button', {
          class: 'btn btn-sm', onclick: () => {
            navigator.clipboard?.writeText('小鱼 · 轻量 Agent Harness').then(() => toastOk('已复制', '小鱼正在待命')).catch(() => {});
          },
        }, '复制小鱼的签名'),
      ]),
      agentHarnessPanel(),
      h('div', { class: 'hint xiaoyu-foot' }, '小鱼的百宝箱入口仍然保留：百宝箱 → 轻量 Agent Harness。'),
    ]));
  },
  destroy() {},
};
