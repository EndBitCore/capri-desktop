const bar=document.querySelector('header');
bar.onmouseenter=()=>window.detached('enter');
bar.onmouseleave=()=>window.detached('leave');
bar.querySelector('button').onclick=()=>window.detached('return');
