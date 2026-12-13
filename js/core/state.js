/* حالة التطبيق في الذاكرة */
import { currentMonthKey } from '../utils/date.js';

export const state = {
  monthKey: currentMonthKey(),
  view: 'dashboard',
  user: null,
  settings: null,
  online: navigator.onLine,
  ready: false,
  charts: []
};

export function setMonth(key) { state.monthKey = key; }
export function destroyCharts() {
  state.charts.forEach((c) => { try { c.destroy(); } catch (e) { /* ignore */ } });
  state.charts = [];
}
