// Removes template-written content so those apps go back into the AI queue
// (unpublished until Gemini writes them). Use after a failed AI run.
import { loadAllApps, appFile, writeJson } from './lib.js';
let n = 0;
for (const a of loadAllApps()) {
  if (a.content?.generatedBy === 'template') {
    writeJson(appFile(a.appId), { ...a, content: null, contentStale: true });
    n++;
  }
}
console.log(`Reset ${n} template pages. Run "npm run content" to write them with AI.`);
