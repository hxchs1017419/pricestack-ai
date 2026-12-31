import {readFileSync,existsSync} from 'node:fs'

export const DEFAULT_OFFICIAL_CATALOG={
 updated:'2026-12-23 UTC',
 items:[
  {
   id:'chatgpt-plus',brand:'ChatGPT',plan:'Plus',label:'ChatGPT Plus',unit:'月',
   match:['chatgpt plus'],channel:'App Store / 官网',
   note:'各区 App Store 标价与官网美元价仅供参考，同名项可能存在不同周期，实际扣款以结算页与税费为准。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:19.99,url:'https://apps.apple.com/us/app/chatgpt/id6448311069'},
    {code:'gb',name:'英国',cc:'GBP',price:19.99,url:'https://apps.apple.com/gb/app/chatgpt/id6448311069'},
    {code:'jp',name:'日本',cc:'JPY',price:3000,url:'https://apps.apple.com/jp/app/chatgpt/id6448311069'},
    {code:'eu',name:'欧元区',cc:'EUR',price:22.99,url:'https://apps.apple.com/de/app/chatgpt/id6448311069'},
    {code:'tr',name:'土耳其',cc:'TRY',price:499.99,url:'https://apps.apple.com/tr/app/chatgpt/id6448311069'},
    {code:'br',name:'巴西',cc:'BRL',price:99.9,url:'https://apps.apple.com/br/app/chatgpt/id6448311069'},
    {code:'in',name:'印度',cc:'INR',price:1999,url:'https://apps.apple.com/in/app/chatgpt/id6448311069'}
   ]
  },
  {
   id:'chatgpt-go',brand:'ChatGPT',plan:'Go',label:'ChatGPT Go',unit:'月',
   match:['chatgpt go'],channel:'App Store',
   note:'ChatGPT Go 为部分地区提供的入门档位，地区可用性与权益以官方页面为准。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:8,url:'https://apps.apple.com/us/app/chatgpt/id6448311069'},
    {code:'gb',name:'英国',cc:'GBP',price:6.99,url:'https://apps.apple.com/gb/app/chatgpt/id6448311069'},
    {code:'jp',name:'日本',cc:'JPY',price:1400,url:'https://apps.apple.com/jp/app/chatgpt/id6448311069'}
   ]
  },
  {
   id:'chatgpt-pro',brand:'ChatGPT',plan:'Pro',label:'ChatGPT Pro',unit:'月',
   match:['chatgpt pro'],channel:'App Store / 官网',
   note:'高配档位官方标价，不同地区 App Store 可能存在税费差异。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:200,url:'https://apps.apple.com/us/app/chatgpt/id6448311069'},
    {code:'gb',name:'英国',cc:'GBP',price:200,url:'https://apps.apple.com/gb/app/chatgpt/id6448311069'},
    {code:'jp',name:'日本',cc:'JPY',price:30000,url:'https://apps.apple.com/jp/app/chatgpt/id6448311069'}
   ]
  },
  {
   id:'claude-pro',brand:'Claude',plan:'Pro',label:'Claude Pro',unit:'月',
   match:['claude pro'],channel:'App Store / 官网',
   note:'Claude 官方个人月付参考价，Web 端与 App Store 渠道可能因税费略有差异。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:20,url:'https://apps.apple.com/us/app/claude-by-anthropic/id6473753684'},
    {code:'gb',name:'英国',cc:'GBP',price:18,url:'https://apps.apple.com/gb/app/claude-by-anthropic/id6473753684'},
    {code:'jp',name:'日本',cc:'JPY',price:3000,url:'https://apps.apple.com/jp/app/claude-by-anthropic/id6473753684'},
    {code:'eu',name:'欧元区',cc:'EUR',price:21.6,url:'https://apps.apple.com/de/app/claude-by-anthropic/id6473753684'},
    {code:'br',name:'巴西',cc:'BRL',price:110,url:'https://apps.apple.com/br/app/claude-by-anthropic/id6473753684'}
   ]
  },
  {
   id:'claude-max-5x',brand:'Claude',plan:'Max 5x',label:'Claude Max 5x',unit:'月',
   match:['claude max'],channel:'官网',
   note:'Claude Max 5x 官方月付高额度档位（另有 20x 档位 USD 200/月）。',
   regions:[
    {code:'us',name:'官网（美元）',cc:'USD',price:100,url:'https://claude.ai/upgrade'}
   ]
  },
  {
   id:'gemini-advanced',brand:'Gemini',plan:'Advanced / AI Pro',label:'Gemini Advanced',unit:'月',
   match:['gemini advanced','google ai pro','gemini pro'],channel:'Google One / App Store',
   note:'对应 Google One AI Premium / Google AI Pro 订阅档位，部分地区含云存储权益。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:19.99,url:'https://one.google.com/about/ai-premium/'},
    {code:'gb',name:'英国',cc:'GBP',price:18.99,url:'https://one.google.com/about/ai-premium/'},
    {code:'jp',name:'日本',cc:'JPY',price:2900,url:'https://one.google.com/about/ai-premium/'},
    {code:'tr',name:'土耳其',cc:'TRY',price:719.99,url:'https://one.google.com/about/ai-premium/'},
    {code:'br',name:'巴西',cc:'BRL',price:96.99,url:'https://one.google.com/about/ai-premium/'},
    {code:'in',name:'印度',cc:'INR',price:1950,url:'https://one.google.com/about/ai-premium/'}
   ]
  },
  {
   id:'cursor-pro',brand:'Cursor',plan:'Pro',label:'Cursor Pro',unit:'月',
   match:['cursor pro'],channel:'官网',
   note:'Cursor 官方按美元统一定价，无分区低价区。',
   regions:[
    {code:'us',name:'官网（美元）',cc:'USD',price:20,url:'https://www.cursor.com/pricing'}
   ]
  },
  {
   id:'midjourney-basic',brand:'Midjourney',plan:'Basic',label:'Midjourney Basic',unit:'月',
   match:['midjourney basic'],channel:'官网',
   note:'Midjourney 官方月付基础档，年付享官方 8 折。',
   regions:[
    {code:'us',name:'官网（美元）',cc:'USD',price:10,url:'https://docs.midjourney.com/docs/plans'}
   ]
  },
  {
   id:'midjourney-standard',brand:'Midjourney',plan:'Standard',label:'Midjourney Standard',unit:'月',
   match:['midjourney standard'],channel:'官网',
   note:'Midjourney 官方月付标准档，含不限量 Relax 出图。',
   regions:[
    {code:'us',name:'官网（美元）',cc:'USD',price:30,url:'https://docs.midjourney.com/docs/plans'}
   ]
  },
  {
   id:'grok-super',brand:'Grok',plan:'SuperGrok',label:'Grok SuperGrok',unit:'月',
   match:['grok','supergrok'],channel:'官网 / App Store',
   note:'xAI SuperGrok 官方月付参考价。',
   regions:[
    {code:'us',name:'美国',cc:'USD',price:30,url:'https://x.ai/grok'},
    {code:'jp',name:'日本',cc:'JPY',price:4500,url:'https://x.ai/grok'}
   ]
  },
  {
   id:'notion-ai',brand:'Notion',plan:'AI 附加包',label:'Notion AI',unit:'月',
   match:['notion ai'],channel:'官网',
   note:'Notion AI 个人按月订阅官方参考价（按年折算 USD 8/月）。',
   regions:[
    {code:'us',name:'官网（美元月付）',cc:'USD',price:10,url:'https://www.notion.com/pricing'}
   ]
  },
  {
   id:'github-copilot',brand:'GitHub Copilot',plan:'Pro',label:'GitHub Copilot',unit:'月',
   match:['github copilot'],channel:'官网',
   note:'GitHub Copilot 个人版官方月付定价。',
   regions:[
    {code:'us',name:'官网（美元）',cc:'USD',price:10,url:'https://github.com/features/copilot/plans'}
   ]
  },
  {
   id:'perplexity-pro-year',brand:'Perplexity',plan:'Pro (年付)',label:'Perplexity Pro',unit:'年',
   match:['perplexity pro'],channel:'官网',
   note:'Perplexity Pro 官方年付标准价（月付为 USD 20）。',
   regions:[
    {code:'us',name:'官网（美元年付）',cc:'USD',price:200,url:'https://www.perplexity.ai/pro'}
   ]
  }
 ]
}

export function loadOfficialCatalog(dir){
 const file=dir+'/official.json'
 if(existsSync(file)){
  try{
   const parsed=JSON.parse(readFileSync(file,'utf8'))
   if(parsed&&Array.isArray(parsed.items))return parsed
  }catch{}
 }
 return DEFAULT_OFFICIAL_CATALOG
}
