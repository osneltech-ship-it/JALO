(() => {
const apply=()=>{const boot=document.querySelector('.boot-screen');if(!boot)return;const body=document.body;if(!body)return;for(const target of [body,document.documentElement])for(const pseudo of [null,'::before','::after']){const image=getComputedStyle(target,pseudo).backgroundImage;if(image && image.includes('url(')){boot.style.setProperty('--jalo-start-background',image);return;}}};
const observer=new MutationObserver(()=>{apply();if(document.querySelector('#app')&&!document.querySelector('.boot-screen'))observer.disconnect();});observer.observe(document.documentElement,{childList:true,subtree:true});requestAnimationFrame(apply);
})();
