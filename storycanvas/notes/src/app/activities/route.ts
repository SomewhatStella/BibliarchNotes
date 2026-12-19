// Fixed same-origin destination for password and OAuth returns. Project IDs
// and the original hash stay in the signing-in tab.
export function GET() {
  return new Response(null, {status:303,headers:{
    Location:'/oc-studio/index.html', 'Cache-Control':'private, no-store',
  }});
}
