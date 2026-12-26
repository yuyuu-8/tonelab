import { spokenTones, type WordTone } from '@tonelab/pitch';
import { numbered, wordFile } from '@tonelab/reading';

export interface PracticeWord {
  hanzi: string;
  /** Dictionary pinyin, one entry per syllable. */
  pinyin: readonly string[];
  /** Dictionary tones, one digit per syllable. */
  tones: string;
  en: string;
  ru: string;
}

/**
 * Words of HSK 1-5 by tone pair, the common ones first. The second syllable starts with a voiceless
 * consonant that interrupts the voice, so the syllables can be told apart reliably, and the
 * speaker's own recording is graded without a remark (scripts/check-words.ts).
 */
const LIST = `
今天|jīn tiān|today|сегодня
飞机|fēi jī|plane|самолёт
医生|yī shēng|doctor|врач
星期|xīng qī|week|неделя
咖啡|kā fēi|coffee|кофе
公司|gōng sī|company|компания, фирма
西瓜|xī guā|watermelon|арбуз
参加|cān jiā|to take part|участвовать
担心|dān xīn|to worry|беспокоиться
香蕉|xiāng jiāo|banana|банан
司机|sī jī|driver|водитель
新鲜|xīn xiān|fresh|свежий

安全|ān quán|safe|безопасный
非常|fēi cháng|very|очень
刚才|gāng cái|just now|только что
空调|kōng tiáo|air conditioner|кондиционер
经常|jīng cháng|often|часто
要求|yāo qiú|to demand|требовать
心情|xīn qíng|mood|настроение
科学|kē xué|science|наука
支持|zhī chí|to support|поддерживать
批评|pī píng|to criticize|критиковать
坚持|jiān chí|to persist|настаивать, не сдаваться
生活|shēng huó|life|жизнь

身体|shēn tǐ|body, health|тело, здоровье
宾馆|bīn guǎn|hotel|гостиница
铅笔|qiān bǐ|pencil|карандаш
危险|wēi xiǎn|dangerous|опасный
辛苦|xīn kǔ|hard, exhausting|тяжёлый, утомительный
标准|biāo zhǔn|standard|стандарт
基础|jī chǔ|foundation|основа
风景|fēng jǐng|scenery|пейзаж
邀请|yāo qǐng|to invite|приглашать

高兴|gāo xìng|glad|рад
商店|shāng diàn|shop|магазин
天气|tiān qì|weather|погода
工作|gōng zuò|work|работа
帮助|bāng zhù|to help|помогать
鸡蛋|jī dàn|egg|яйцо
生病|shēng bìng|to fall ill|заболеть
方便|fāng biàn|convenient|удобный
机会|jī huì|chance|шанс, возможность
生气|shēng qì|angry|сердиться
安静|ān jìng|quiet|тихий
相信|xiāng xìn|to believe|верить

昨天|zuó tiān|yesterday|вчера
明天|míng tiān|tomorrow|завтра
房间|fáng jiān|room|комната
时间|shí jiān|time|время
旁边|páng biān|beside|рядом
国家|guó jiā|country|страна
结婚|jié hūn|to get married|пожениться
年轻|nián qīng|young|молодой
离开|lí kāi|to leave|уйти, покинуть
聊天|liáo tiān|to chat|болтать
成功|chéng gōng|success|успех
毛巾|máo jīn|towel|полотенце

同学|tóng xué|classmate|одноклассник
学习|xué xí|to study|учиться
篮球|lán qiú|basketball|баскетбол
银行|yín háng|bank|банк
厨房|chú fáng|kitchen|кухня
其实|qí shí|actually|на самом деле
着急|zháo jí|anxious|волноваться, спешить
儿童|ér tóng|children|дети
完全|wán quán|completely|полностью
平时|píng shí|usually|обычно
流行|liú xíng|popular|популярный
留学|liú xué|to study abroad|учиться за границей

词典|cí diǎn|dictionary|словарь
啤酒|pí jiǔ|beer|пиво
如果|rú guǒ|if|если
食品|shí pǐn|food|продукты
结果|jié guǒ|result|результат
人口|rén kǒu|population|население
成果|chéng guǒ|achievement|достижение
传染|chuán rǎn|to infect|заражать
从此|cóng cǐ|from then on|с тех пор
防止|fáng zhǐ|to prevent|предотвращать
模仿|mó fǎng|to imitate|подражать
雄伟|xióng wěi|majestic|величественный

学校|xué xiào|school|школа
城市|chéng shì|city|город
游戏|yóu xì|game|игра
同事|tóng shì|colleague|коллега
决定|jué dìng|to decide|решить
结束|jié shù|to finish|закончить(ся)
环境|huán jìng|environment|окружающая среда
难过|nán guò|sad|грустный
杂志|zá zhì|magazine|журнал
合适|hé shì|suitable|подходящий
情况|qíng kuàng|situation|ситуация
活动|huó dòng|activity|мероприятие

老师|lǎo shī|teacher|учитель
火车|huǒ chē|train|поезд
已经|yǐ jīng|already|уже
小心|xiǎo xīn|careful|осторожно
北方|běi fāng|the north|север
简单|jiǎn dān|simple|простой
小说|xiǎo shuō|novel|роман
可惜|kě xī|what a pity|жаль
首都|shǒu dū|capital|столица
饼干|bǐng gān|biscuit|печенье
紧张|jǐn zhāng|nervous|нервничать
演出|yǎn chū|performance|выступление

以前|yǐ qián|before|раньше
小时|xiǎo shí|hour|час
起床|qǐ chuáng|to get up|вставать
检查|jiǎn chá|to check|проверять
水平|shuǐ píng|level|уровень
解决|jiě jué|to solve|решать (проблему)
选择|xuǎn zé|to choose|выбирать
警察|jǐng chá|police|полиция
网球|wǎng qiú|tennis|теннис
感觉|gǎn jué|to feel|чувствовать
整齐|zhěng qí|tidy|аккуратный
准时|zhǔn shí|on time|вовремя

水果|shuǐ guǒ|fruit|фрукты
手表|shǒu biǎo|watch|наручные часы
了解|liǎo jiě|to understand|понимать, знать
也许|yě xǔ|maybe|может быть
允许|yǔn xǔ|to allow|разрешать
勇敢|yǒng gǎn|brave|смелый
减少|jiǎn shǎo|to reduce|уменьшать
语法|yǔ fǎ|grammar|грамматика
理解|lǐ jiě|to comprehend|понимать
引起|yǐn qǐ|to cause|вызывать

考试|kǎo shì|exam|экзамен
米饭|mǐ fàn|rice|рис
准备|zhǔn bèi|to prepare|готовить(ся)
跑步|pǎo bù|to run|бегать
以后|yǐ hòu|later|потом
眼镜|yǎn jìng|glasses|очки
比较|bǐ jiào|rather; to compare|довольно; сравнивать
可是|kě shì|but|но
免费|miǎn fèi|free of charge|бесплатный
有趣|yǒu qù|interesting|интересный
感谢|gǎn xiè|to thank|благодарить
暑假|shǔ jià|summer holidays|летние каникулы

大家|dà jiā|everyone|все
上班|shàng bān|to go to work|ходить на работу
汽车|qì chē|car|автомобиль
面包|miàn bāo|bread|хлеб
蛋糕|dàn gāo|cake|торт
电梯|diàn tī|lift|лифт
健康|jiàn kāng|health|здоровье
菜单|cài dān|menu|меню
认真|rèn zhēn|diligent|старательный
衬衫|chèn shān|shirt|рубашка
必须|bì xū|must|обязательно
律师|lǜ shī|lawyer|юрист

问题|wèn tí|question|вопрос
练习|liàn xí|exercise|упражнение
地图|dì tú|map|карта
复习|fù xí|to review|повторять
季节|jì jié|season|время года
数学|shù xué|maths|математика
特别|tè bié|especially|особенно
热情|rè qíng|warm, friendly|радушный
幸福|xìng fú|happiness|счастье
爱情|ài qíng|love|любовь
复杂|fù zá|complicated|сложный
性格|xìng gé|character|характер

报纸|bào zhǐ|newspaper|газета
办法|bàn fǎ|way, method|способ
或者|huò zhě|or|или
校长|xiào zhǎng|headteacher|директор школы
作者|zuò zhě|author|автор
记者|jì zhě|journalist|журналист
地址|dì zhǐ|address|адрес
最好|zuì hǎo|best|лучше всего
后悔|hòu huǐ|to regret|жалеть
特点|tè diǎn|feature|особенность
效果|xiào guǒ|effect|эффект

再见|zài jiàn|goodbye|до свидания
现在|xiàn zài|now|сейчас
电视|diàn shì|television|телевизор
电话|diàn huà|telephone|телефон
睡觉|shuì jiào|to sleep|спать
看见|kàn jiàn|to see|увидеть
但是|dàn shì|but|но
教室|jiào shì|classroom|класс, аудитория
运动|yùn dòng|sport|спорт
介绍|jiè shào|to introduce|представлять
世界|shì jiè|world|мир
照片|zhào piàn|photo|фотография

桌子|zhuō zi|table|стол
杯子|bēi zi|cup|чашка, стакан
衣服|yī fu|clothes|одежда
先生|xiān sheng|Mr, sir|господин
休息|xiū xi|to rest|отдыхать
哥哥|gē ge|older brother|старший брат
叔叔|shū shu|uncle|дядя
清楚|qīng chu|clear|ясный, понятный
舒服|shū fu|comfortable|удобный, приятный
窗户|chuāng hu|window|окно

孩子|hái zi|child|ребёнок
儿子|ér zi|son|сын
名字|míng zi|name|имя
学生|xué sheng|student|ученик, студент
时候|shí hou|moment, when|время, когда
觉得|jué de|to think, to feel|считать, казаться
头发|tóu fa|hair|волосы
葡萄|pú tao|grape|виноград
裙子|qún zi|skirt|юбка
鼻子|bí zi|nose|нос
盘子|pán zi|plate|тарелка
凉快|liáng kuai|cool|прохладный

椅子|yǐ zi|chair|стул
喜欢|xǐ huan|to like|нравиться
姐姐|jiě jie|older sister|старшая сестра
眼睛|yǎn jing|eye|глаз
耳朵|ěr duo|ear|ухо
左边|zuǒ bian|on the left|слева
饺子|jiǎo zi|dumplings|пельмени
暖和|nuǎn huo|warm|тёплый
马虎|mǎ hu|careless|небрежный

裤子|kù zi|trousers|брюки
谢谢|xiè xie|thank you|спасибо
爸爸|bà ba|dad|папа
弟弟|dì di|younger brother|младший брат
事情|shì qing|matter, thing|дело
客气|kè qi|polite|вежливый
帽子|mào zi|hat|шапка
右边|yòu bian|on the right|справа
意思|yì si|meaning|значение
照顾|zhào gu|to take care of|заботиться
厉害|lì hai|awesome; severe|крутой; сильный
味道|wèi dao|taste|вкус

不错|bù cuò|not bad|неплохо
一起|yī qǐ|together|вместе
一定|yī dìng|certainly|обязательно
一共|yī gòng|altogether|всего, итого
一直|yī zhí|all the time|всё время
一般|yī bān|ordinary; usually|обычный; обычно
一切|yī qiè|everything|всё
不但|bù dàn|not only|не только
不仅|bù jǐn|not only|не только
不管|bù guǎn|no matter|неважно
`;

export const WORDS: readonly PracticeWord[] = LIST.trim()
  .split(/\n+/)
  .map((line) => {
    const [hanzi, reading, en, ru] = line.split('|') as [string, string, string, string];
    const pinyin = reading.split(' ');
    return { hanzi, pinyin, tones: pinyin.map((s) => numbered(s).at(-1)).join(''), en, ru };
  });

/** 不 and 一 change their own tone, so their words are a group apart. */
export const CHANGING = '不一';
export const groupOf = ({ hanzi, tones }: PracticeWord) =>
  /^[不一]/.test(hanzi) ? CHANGING : tones;

/** Native recording (Audio-CMN, CC BY-SA 4.0). */
export const recordingFor = ({ hanzi }: PracticeWord) => wordFile(hanzi);

export const syllablesOf = ({ hanzi, tones }: PracticeWord) =>
  [...hanzi].map((h, i) => ({ hanzi: h, tone: Number(tones[i]) as WordTone }));

export const spokenOf = (w: PracticeWord): WordTone[] => spokenTones(syllablesOf(w));
