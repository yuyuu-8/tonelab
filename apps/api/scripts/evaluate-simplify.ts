/**
 * Runs the real simplifier on sample texts and prints how much of each is within the level.
 *   pnpm --filter @tonelab/api evaluate [level] [provider]
 * Spends the provider's quota: up to two requests per text.
 */
import type { HskLevel } from '@tonelab/reading';
import { loadConfig } from '../src/config.js';
import { loadLexicon } from '../src/lexicon.js';
import { openAiCompatible } from '../src/llm.js';
import { simplify } from '../src/simplify.js';

const TEXTS = [
  '近年来，随着移动互联网的迅速普及，越来越多的年轻人倾向于通过手机应用订购外卖，而不愿亲自下厨。专家指出，长期食用外卖可能导致营养失衡，进而引发肥胖等健康隐患。',
  '故宫位于北京市中心，始建于1406年，曾是明清两代二十四位皇帝的宫殿。如今它是世界上规模最大、保存最为完整的木质结构古建筑群之一，每年接待游客超过一千万人次。',
  '昨日凌晨，受台风影响，广东沿海多地遭遇暴雨袭击，部分道路积水严重，数十趟列车被迫停运。当地政府已紧急转移两千余名居民，目前尚无人员伤亡报告。',
  '李明原本在上海一家外资企业担任工程师，收入颇丰。然而三年前，他毅然辞去职务，返回家乡云南种植咖啡。起初亲友纷纷质疑他的抉择，如今他的咖啡已远销欧洲。',
  '研究人员对两千名成年人进行了为期十年的追踪调查，结果显示，每天步行三十分钟以上的人患心脏病的概率比久坐者低约百分之三十。不过研究者强调，这并不能证明步行是唯一原因。',
  '租客若提前解除合同，应至少提前三十日以书面形式通知房东，否则押金不予退还。房屋内的家具如有损坏，由租客承担维修费用，自然损耗除外。',
];

const level = Number(process.argv[2] ?? 4) as HskLevel;
const wanted = process.argv[3];
const options = loadConfig().providers.find((p) => !wanted || p.name === wanted);
if (!options) throw new Error('No provider key in .env');
const provider = openAiCompatible(options);
const lexicon = loadLexicon();
const percent = (x: number) => `${(100 * x).toFixed(0)} %`;

let before = 0;
let after = 0;
let requests = 0;
for (const text of TEXTS) {
  const drafts: string[] = [];
  const llm = {
    name: provider.name,
    async complete(messages: Parameters<typeof provider.complete>[0]) {
      // Free tiers allow about ten requests a minute.
      await new Promise((resolve) => setTimeout(resolve, 5_500));
      const draft = await provider.complete(messages);
      drafts.push(draft);
      return draft;
    },
  };
  const result = await simplify(text, level, llm, lexicon);
  before += result.before.share / TEXTS.length;
  after += result.after.share / TEXTS.length;
  requests += drafts.length;
  console.log(
    `\n${percent(result.before.share)} -> ${percent(result.after.share)}, ` +
      `answer ${result.attempts} of ${drafts.length}, ` +
      `still above: ${result.after.above.join(' ') || '-'}`,
  );
  console.log(result.text);
}
console.log(
  `\n${options.model}, HSK ${level}: ${percent(before)} -> ${percent(after)} on average, ` +
    `${(requests / TEXTS.length).toFixed(1)} requests per text`,
);
