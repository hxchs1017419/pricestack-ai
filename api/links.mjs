import {link} from './import.mjs'

// Outbound links are never fetched by the server. Keep shop SPA routes intact.
const privateKey=/^(?:token|accesstoken|refreshtoken|idtoken|apikey|key|secret|clientsecret|auth|authorization|authcode|session|sessionid|phpsessid|jsessionid|sid|password|passwd|pwd|cookie|signature|xamzsignature|credential|credentials)$/
export function publicLink(value){
 if(typeof value!=='string'||!/^[ ]*https:\/\/[^/?#\s]+/i.test(value)||/[\\\p{Cc}\p{Cf}]/u.test(value)||!link(value))return ''
 const u=new URL(value)
 if(u.href.length>1500||/(^|\.)(localhost|local|internal|lan|localdomain|intranet|home\.arpa)$/i.test(u.hostname))return ''
 if(!u.hostname.split('.').every(label=>/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))return ''
 const params=new URLSearchParams(u.hash.slice(1).replaceAll('?','&'))
 for(const name of [...u.searchParams.keys(),...params.keys()]){
 if(privateKey.test(name.toLowerCase().replace(/[^a-z0-9]/g,'')))return ''
 }
 return u.href
}

export function enteredLink(value){
 if(value==='')return ''
 const url=publicLink(value)
 if(!url)throw Error('请填写公开 HTTPS 链接，去掉登录信息、密钥或内网地址')
 return url
}

export const storeLink=id=>typeof id==='string'&&/^S\d{1,32}$/.test(id)?'https://www.16688.com.cn/shop/'+id:''
