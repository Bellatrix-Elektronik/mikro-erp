export const THEME_KEY = "panel-theme";
/** Kayıtlı tercih yoksa işletim sisteminin teması kullanılır. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}")}catch(e){}if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")`;
