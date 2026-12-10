// Accept either a provider base URL or the complete chat completions endpoint.
export function modelConnection(source, endpoint, model) {
  if (!['api', 'local'].includes(source)) throw Error('未知模型来源');
  if (!model?.trim()) throw Error('请先在工作台设置中填写模型名称。');
  let url;
  try { url = new URL(endpoint); } catch { throw Error('请填写完整的模型服务地址。'); }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash) throw Error('服务地址不能包含账号、密钥或查询参数。');
  if (source === 'local' && (!loopback || !['http:', 'https:'].includes(url.protocol)))
    throw Error('本地模型请使用本机的 localhost、127.0.0.1 或 [::1] 地址。');
  if (source === 'api' && url.protocol !== 'https:') throw Error('云端 API 需要 HTTPS 地址。');
  const baseURL = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  const google = source === 'api' && baseURL === 'https://generativelanguage.googleapis.com/v1beta/openai';
  return {source, baseURL, model:model.trim(), google};
}
