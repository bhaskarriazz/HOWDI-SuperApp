// Declarative real-browser operations only. No arbitrary script, fetch, storage mutation, mocks or queue model.
import{requireValue}from'./contract.mjs';
export function nativeDriver(page,s){
 const value=key=>key.split('.').reduce((v,k)=>v?.[k],s);
 const locator=x=>x.css?page.locator(x.css):page.getByRole(x.role,{name:x.name,exact:true});
 async function steps(name){const plan=requireValue(s.hostedUiPlans?.[name],`Actual hosted UI selector plan '${name}' unavailable`);if(!plan.length)throw Error('Empty UI plan');
  for(const step of plan){const el=locator(step.target);if(step.action==='click')await el.click();else if(step.action==='fill'){const text=requireValue(value(step.valueFrom),'Private UI input value missing');await el.fill(String(text));}else if(step.action==='visible')await el.waitFor({state:'visible'});else if(step.action==='check')await el.check();else throw Error('Unsupported UI operation');}
 }
 return{steps,async retain(){const target=requireValue(s.hostedUiPlans?.retainedAction,'Actual retained-action selector missing');await locator(target).evaluate(el=>{const k=Object.keys(el).find(k=>k.startsWith('__reactProps$'));if(!k||typeof el[k].onClick!=='function')throw Error('No actual React action on selected control');window.__cw2RetainedAction=el[k].onClick;});},async invokeRetained(){await page.evaluate(async()=>{if(typeof window.__cw2RetainedAction!=='function')throw Error('Retained actual action missing');await window.__cw2RetainedAction();});}};
}
