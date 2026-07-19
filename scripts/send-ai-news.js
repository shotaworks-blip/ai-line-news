/**
 * Google News RSS から AI 関連ニュースを取得し、
 * LINE Flex Message (カルーセル) で自分の LINE にブロードキャスト配信する。
 *
 * 実行: node scripts/send-ai-news.js
 * 必須環境変数: LINE_CHANNEL_ACCESS_TOKEN
 */
import 'dotenv/config';
import { XMLParser } from 'fast-xml-parser';

const RSS_URL = 'https://news.google.com/rss/search?q=AI&hl=ja&gl=JP&ceid=JP:ja';
const MAX_ITEMS = 5;
const LINE_BROADCAST_URL = 'https://api.line.me/v2/bot/message/broadcast';

async function fetchNewsItems() {
  const res = await fetch(RSS_URL);
  if (!res.ok) {
    throw new Error(`RSSの取得に失敗しました: ${res.status}`);
  }
  const xml = await res.text();

  const parser = new XMLParser({ ignoreAttributes: false });
  const data = parser.parse(xml);
  const rawItems = data?.rss?.channel?.item ?? [];
  const items = Array.isArray(rawItems) ? rawItems : [rawItems];

  return items.slice(0, MAX_ITEMS).map((item) => {
    const rawTitle = String(item.title ?? '').trim();
    const { title, source } = splitTitleAndSource(rawTitle, item.source);
    return { title, source, link: item.link };
  });
}

// Google News のタイトルは "見出し - 配信元" 形式で来るため分離する
function splitTitleAndSource(rawTitle, sourceField) {
  const idx = rawTitle.lastIndexOf(' - ');
  if (idx === -1) {
    return { title: rawTitle, source: extractSourceText(sourceField) };
  }
  return {
    title: rawTitle.slice(0, idx),
    source: rawTitle.slice(idx + 3) || extractSourceText(sourceField),
  };
}

function extractSourceText(sourceField) {
  if (typeof sourceField === 'string') return sourceField;
  if (sourceField && typeof sourceField === 'object') {
    return sourceField['#text'] ?? 'AIニュース';
  }
  return 'AIニュース';
}

function buildFlexMessage(newsItems) {
  const bubbles = newsItems.map((news) => ({
    type: 'bubble',
    size: 'kilo',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'text',
          text: news.source,
          size: 'xs',
          color: '#888888',
        },
        {
          type: 'text',
          text: news.title,
          weight: 'bold',
          size: 'md',
          wrap: true,
          maxLines: 4,
        },
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#06C755',
          action: {
            type: 'uri',
            label: '記事を読む',
            uri: news.link,
          },
        },
      ],
    },
  }));

  return {
    type: 'flex',
    altText: '本日のAIニュース',
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}

async function sendBroadcast(message) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) {
    throw new Error('環境変数 LINE_CHANNEL_ACCESS_TOKEN が設定されていません');
  }

  const res = await fetch(LINE_BROADCAST_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ messages: [message] }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LINEへの配信に失敗しました: ${res.status} ${body}`);
  }
}

async function main() {
  const newsItems = await fetchNewsItems();
  if (newsItems.length === 0) {
    console.log('取得できるニュースがありませんでした。');
    return;
  }

  const message = buildFlexMessage(newsItems);
  await sendBroadcast(message);
  console.log(`AIニュース${newsItems.length}件をLINEに配信しました。`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
