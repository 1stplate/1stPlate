/**
 * Runs before first paint (see layout.tsx). On iOS, a home-screen app can get
 * a layout viewport shorter than the screen, which lifts `bottom: 0` bars off
 * the edge. This sets --bottom-gap to the shortfall so they can sit flush.
 * In a normal browser tab it stays 0.
 */
export const viewportGapScript = `(function(){
var standalone=navigator.standalone||matchMedia("(display-mode: standalone)").matches;
if(!standalone)return;
var root=document.documentElement;
function update(){
var w=screen.width,h=screen.height;
var full=matchMedia("(orientation: landscape)").matches?Math.min(w,h):Math.max(w,h);
var gap=Math.max(0,Math.round(full-innerHeight));
if(gap>200)gap=0;
root.style.setProperty("--bottom-gap",gap+"px");
}
update();
addEventListener("resize",update);
addEventListener("orientationchange",update);
addEventListener("scroll",update,{passive:true});
addEventListener("pageshow",update);
if(window.visualViewport)visualViewport.addEventListener("resize",update);
})();`;
