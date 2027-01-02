import './ui/styles.css';
import { CampusEngine } from './game/engine';
import { CampusHUD } from './ui/hud';

declare const __BUILD_TIME__: string;

// 兩款配色切換：預設 A（深藍金黃），網址加 ?theme=b 切換 B（暖白深墨墨綠）
if (new URLSearchParams(window.location.search).get('theme') === 'b') {
  document.documentElement.dataset.theme = 'b';
}

const canvasRoot = document.getElementById('canvas-root')!;
const hudRoot = document.getElementById('hud-root')!;

let hud: CampusHUD;

const engine = new CampusEngine(canvasRoot, {
  onSnapshot: (snap) => {
    hud?.update(snap);
  },
  onArrive: (dest) => {
    if (hud.challenge.handleArrive(dest.id)) return;
    hud.showToast(`已抵達「${dest.name}」`);
    hud.showInfoCard(dest, true);
  },
  onUnlockWaypoint: (dest) => {
    hud.showToast(`已解鎖傳送錨點：${dest.name}`);
  },
  onNearbyChange: () => {
    // reserved for future NPC/door prompt
  },
  onPlaytestUpdate: (state) => {
    hud?.updatePlaytest(state);
  },
});

hud = new CampusHUD(hudRoot, engine, __BUILD_TIME__);
hud.update(engine.getSnapshotPublic());
hud.updatePlaytest(engine.getPlaytestState());
