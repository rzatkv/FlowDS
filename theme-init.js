(function(){try{
var m=localStorage.getItem('flowds-theme-mode')||'auto';
var dark=m==='dark'||(m==='auto'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.dataset.mode=dark?'dark':'light';
var lang=localStorage.getItem('flowds-lang')||'fa';
document.documentElement.lang=lang;
document.documentElement.dir=(lang==='fa'||lang==='ar')?'rtl':'ltr';
}catch(e){}})();
