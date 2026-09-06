import { type PluginLocaleBundles, usePluginI18n } from '@hermes/plugin-sdk'
import { useMemo } from 'react'

type SystemsMessages = {
  title: string
  online: string
  offline: string
  model: string
  profile: string
  browser: string
  browserHelp: string
  tools: string
  toolsHelp: string
  memory: string
  memoryHelp: string
  agents: string
  agentsHelp: string
  automation: string
  automationHelp: string
  messaging: string
  messagingHelp: string
  wallet: string
  walletHelp: string
  walletSetup: string
  walletSetupHelp: string
  walletInstalling: string
  walletGuideInstalled: string
  walletInstallFailed: string
  walletInstallUnverified: string
  walletUnsupported: string
  walletUnsupportedHelp: string
  connections: string
  connectionsHelp: string
  health: string
  healthHelp: string
  runtime: string
  pocketlm: string
  computer: string
  ready: string
  starting: string
  stopped: string
  unavailable: string
  refresh: string
  load: string
  unload: string
  openrouter: string
  fixProblems: string
  fixing: string
  healthy: string
}

const en: SystemsMessages = {
  title: 'Systems',
  online: 'Online',
  offline: 'Offline',
  model: 'Model',
  profile: 'Profile',
  browser: 'Browser',
  browserHelp: 'Open the controllable in-app browser',
  tools: 'Tools & sandbox',
  toolsHelp: 'Browser, computer, terminal, code and sandbox controls',
  memory: 'World memory',
  memoryHelp: 'Inspect durable knowledge and learned relationships',
  agents: 'Agents',
  agentsHelp: 'Manage specialized profiles and workers',
  automation: 'Automation',
  automationHelp: 'Scheduled and recurring work',
  messaging: 'Messaging',
  messagingHelp: 'Email, chat and external communication channels',
  wallet: 'Payment guide',
  walletHelp: 'Configure a provider; no wallet or funds are created automatically',
  walletSetup: 'Install payment guide',
  walletSetupHelp: 'Adds setup instructions only — it does not create a wallet',
  walletInstalling: 'Installing payment guide…',
  walletGuideInstalled: 'Payment setup guide installed and verified',
  walletInstallFailed: 'Could not install the payment setup guide',
  walletInstallUnverified: 'Installation finished but the payment guide was not found',
  walletUnsupported: 'Payment guide unavailable',
  walletUnsupportedHelp: 'The bundled payment tools do not support Windows',
  connections: 'Connections',
  connectionsHelp: 'Machines, gateways and remote environments',
  health: 'System health',
  healthHelp: 'Gateway status, logs, repairs and diagnostics',
  runtime: 'Core runtime',
  pocketlm: 'PocketLM local worker',
  computer: 'Computer control',
  ready: 'Ready',
  starting: 'Starting',
  stopped: 'Stopped',
  unavailable: 'Unavailable',
  refresh: 'Check all',
  load: 'Load',
  unload: 'Unload',
  openrouter: 'OpenRouter',
  fixProblems: 'Fix problems',
  fixing: 'Fixing…',
  healthy: 'No known problems'
}

const ja: SystemsMessages = {
  title: 'システム',
  online: 'オンライン',
  offline: 'オフライン',
  model: 'モデル',
  profile: 'プロファイル',
  browser: 'ブラウザー',
  browserHelp: '操作可能なアプリ内ブラウザーを開く',
  tools: 'ツールとサンドボックス',
  toolsHelp: 'ブラウザー、PC、端末、コード、サンドボックスの制御',
  memory: '世界記憶',
  memoryHelp: '永続知識と学習した関係を確認',
  agents: 'エージェント',
  agentsHelp: '専門プロファイルとワーカーを管理',
  automation: '自動化',
  automationHelp: '予約済み・定期実行の作業',
  messaging: 'メッセージ',
  messagingHelp: 'メール、チャット、外部通信チャネル',
  wallet: '決済ガイド',
  walletHelp: 'プロバイダーを設定します。ウォレットや資金は自動作成されません',
  walletSetup: '決済ガイドをインストール',
  walletSetupHelp: '設定手順のみを追加します。ウォレットは作成しません',
  walletInstalling: '決済ガイドをインストール中…',
  walletGuideInstalled: '決済設定ガイドをインストールして確認しました',
  walletInstallFailed: '決済設定ガイドをインストールできませんでした',
  walletInstallUnverified: 'インストールは完了しましたが、決済ガイドが見つかりません',
  walletUnsupported: '決済ガイドは利用できません',
  walletUnsupportedHelp: '同梱の決済ツールは Windows に対応していません',
  connections: '接続',
  connectionsHelp: 'マシン、ゲートウェイ、リモート環境',
  health: 'システム状態',
  healthHelp: 'ゲートウェイ、ログ、修復、診断',
  runtime: 'コアランタイム',
  pocketlm: 'PocketLM ローカルワーカー',
  computer: 'コンピューター操作',
  ready: '準備完了',
  starting: '起動中',
  stopped: '停止',
  unavailable: '利用不可',
  refresh: 'すべて確認',
  load: '読込',
  unload: '解放',
  openrouter: 'OpenRouter',
  fixProblems: '問題を修復',
  fixing: '修復中…',
  healthy: '既知の問題なし'
}

const zh: SystemsMessages = {
  title: '系统',
  online: '在线',
  offline: '离线',
  model: '模型',
  profile: '配置',
  browser: '浏览器',
  browserHelp: '打开可控制的内置浏览器',
  tools: '工具与沙箱',
  toolsHelp: '浏览器、电脑、终端、代码和沙箱控制',
  memory: '世界记忆',
  memoryHelp: '查看持久知识和学习关系',
  agents: '智能体',
  agentsHelp: '管理专业配置和工作单元',
  automation: '自动化',
  automationHelp: '计划和重复执行的工作',
  messaging: '通信',
  messagingHelp: '邮件、聊天和外部通信渠道',
  wallet: '支付指南',
  walletHelp: '配置支付服务；不会自动创建钱包或资金',
  walletSetup: '安装支付指南',
  walletSetupHelp: '仅添加设置说明，不会创建钱包',
  walletInstalling: '正在安装支付指南…',
  walletGuideInstalled: '支付设置指南已安装并验证',
  walletInstallFailed: '无法安装支付设置指南',
  walletInstallUnverified: '安装已完成，但未找到支付指南',
  walletUnsupported: '支付指南不可用',
  walletUnsupportedHelp: '内置支付工具不支持 Windows',
  connections: '连接',
  connectionsHelp: '机器、网关和远程环境',
  health: '系统健康',
  healthHelp: '网关状态、日志、修复和诊断',
  runtime: '核心运行时',
  pocketlm: 'PocketLM 本地工作模型',
  computer: '电脑控制',
  ready: '就绪',
  starting: '启动中',
  stopped: '已停止',
  unavailable: '不可用',
  refresh: '全部检查',
  load: '加载',
  unload: '卸载',
  openrouter: 'OpenRouter',
  fixProblems: '修复问题',
  fixing: '修复中…',
  healthy: '没有已知问题'
}

const zhHant: SystemsMessages = {
  title: '系統',
  online: '在線',
  offline: '離線',
  model: '模型',
  profile: '設定檔',
  browser: '瀏覽器',
  browserHelp: '開啟可控制的內建瀏覽器',
  tools: '工具與沙箱',
  toolsHelp: '瀏覽器、電腦、終端、程式碼和沙箱控制',
  memory: '世界記憶',
  memoryHelp: '查看持久知識和學習關係',
  agents: '智能體',
  agentsHelp: '管理專業設定檔和工作單元',
  automation: '自動化',
  automationHelp: '排程和重複執行的工作',
  messaging: '通訊',
  messagingHelp: '郵件、聊天和外部通訊管道',
  wallet: '付款指南',
  walletHelp: '設定付款服務；不會自動建立錢包或資金',
  walletSetup: '安裝付款指南',
  walletSetupHelp: '只加入設定說明，不會建立錢包',
  walletInstalling: '正在安裝付款指南…',
  walletGuideInstalled: '付款設定指南已安裝並驗證',
  walletInstallFailed: '無法安裝付款設定指南',
  walletInstallUnverified: '安裝已完成，但找不到付款指南',
  walletUnsupported: '付款指南無法使用',
  walletUnsupportedHelp: '內建付款工具不支援 Windows',
  connections: '連線',
  connectionsHelp: '機器、閘道和遠端環境',
  health: '系統健康',
  healthHelp: '閘道狀態、記錄、修復和診斷',
  runtime: '核心執行環境',
  pocketlm: 'PocketLM 本機工作模型',
  computer: '電腦控制',
  ready: '就緒',
  starting: '啟動中',
  stopped: '已停止',
  unavailable: '無法使用',
  refresh: '全部檢查',
  load: '載入',
  unload: '卸載',
  openrouter: 'OpenRouter',
  fixProblems: '修復問題',
  fixing: '修復中…',
  healthy: '沒有已知問題'
}

export const SYSTEMS_LOCALES: PluginLocaleBundles = { en, ja, zh, 'zh-hant': zhHant }

export function useSystems(): SystemsMessages {
  const t = usePluginI18n('systems')

  return useMemo(() => Object.fromEntries(Object.keys(en).map(key => [key, t(key)])) as SystemsMessages, [t])
}
