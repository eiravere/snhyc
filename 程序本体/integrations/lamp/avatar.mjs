const roots=['douyinpic.com','douyinstatic.com','byteimg.com'];
export function avatarTarget(value){
  let url;try{url=new URL(value);}catch{throw new Error('头像链接无效');}
  if(url.protocol!=='https:'||url.username||url.password||url.port||!roots.some(root=>url.hostname===root||url.hostname.endsWith('.'+root)))throw new Error('头像来源不在允许的抖音图片域名内');
  return url;
}
export async function copyProfileAvatar(value,storeImage,{fetcher=fetch}={}){
  if(!value)return '';
  let url=avatarTarget(value);const signal=AbortSignal.timeout(6000);
  for(let hop=0;hop<3;hop++){
    const response=await fetcher(url,{redirect:'manual',signal,headers:{Referer:'https://www.douyin.com/'}});
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.get('location');await response.body?.cancel();if(!location)throw new Error('头像跳转无效');url=avatarTarget(new URL(location,url).href);continue;
    }
    if(!response.ok)throw new Error('头像下载暂时不可用');
    const mime=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();
    if(!['image/png','image/jpeg','image/webp'].includes(mime)){await response.body?.cancel();throw new Error('头像格式暂不支持');}
    if(Number(response.headers.get('content-length')||0)>300000){await response.body?.cancel();throw new Error('头像图片过大');}
    const chunks=[];let size=0;
    for await(const chunk of response.body||[]){size+=chunk.length;if(size>300000)throw new Error('头像图片过大');chunks.push(chunk);}
    return storeImage(`data:${mime};base64,${Buffer.concat(chunks).toString('base64')}`,300000);
  }
  throw new Error('头像跳转次数过多');
}
