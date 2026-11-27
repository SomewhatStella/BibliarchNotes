import {parseUnsubscribeToken,unsubscribe} from '../../unsubscribe/unsubscribe';

/*
 * One-click unsubscribe (RFC 8058). Reminder emails carry
 *   List-Unsubscribe: <https://bibliarch.com/unsubscribe?token=…>
 *   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 * so mail apps POST "List-Unsubscribe=One-Click" here with the token in the query string.
 * Only POST changes anything; a GET (a scanner, a person) is sent to the confirmation page.
 */
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const token=parseUnsubscribeToken(new URL(request.url).searchParams.get('token'));
 if(!token)return Response.json({ok:false,error:'missing or invalid token'},{status:400});
 const result=await unsubscribe(token);
 // An unknown token is answered 200 too: there's nothing to retry, and it reveals nothing.
 if(result==='error')return Response.json({ok:false},{status:503,headers:{'Retry-After':'300'}});
 return Response.json({ok:true},{status:200,headers:{'Cache-Control':'no-store'}});
}

export function GET(request:Request){
 const token=parseUnsubscribeToken(new URL(request.url).searchParams.get('token'));
 return new Response(null,{status:303,headers:{Location:token?`/unsubscribe?token=${token}`:'/unsubscribe'}});
}
