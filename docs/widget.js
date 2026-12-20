(()=>{
 const base=new URL('.',document.currentScript.src)
 window.LoomTryOn={open(sku){
 const dialog=document.createElement('dialog'),frame=document.createElement('iframe'),close=document.createElement('button')
 dialog.style='border:0;padding:0;border-radius:16px;width:min(1150px,96vw);max-width:96vw;background:#f7f6f1'
 close.textContent='Close ×';close.style='float:right;margin:6px 14px;border:0;background:none;cursor:pointer;font-size:16px'
 frame.src=base+'?embed=1&sku='+encodeURIComponent(sku)
 frame.allow='camera';frame.title='Virtual fitting room';frame.style='width:100%;height:83dvh;display:block;border:0'
 close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove()
 dialog.append(close,frame);document.body.append(dialog);dialog.showModal()
 }}
})()
