import {ComparisonModel} from './comparison-model.mjs';
// Frontend design fixture. Every observation is invented; no research source is imported.
// Notebook cell b5f30564 scenario_metrics: mean within threat, then equal-threat mean.
// These are mock values only; no paper values, raw rewards or notebook outputs are imported.
export function meanEfficiency(samples){const values=(Array.isArray(samples)?samples:[samples]).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;}
export const fixture = Object.freeze({
  id:'rcc-visual-review-r12', synthetic:true, initialFocus:'online',
  notice:'UI DESIGN REVIEW · ILLUSTRATIVE VALUES ONLY',
  context:{foundation:'Synthetic foundation A',topology:'Synthetic mesh',networkScale:'12 nodes',replay:'Tb',allocator:'Illustrative Thompson allocator',horizon:'6,000 illustrative frames',block:'Illustrative block 0',environment:'Synthetic environment'},
  capacities:[1,1.5,2],
  policies:[
    {id:'g',name:'GNeuralUCB',short:'G',color:'#2865ed',shape:'circle'},
    {id:'exp',name:'EXPNeuralUCB',short:'EXP',color:'#00a58b',shape:'triangle'},
    {id:'cp',name:'CPursuitNeuralUCB',short:'CP',color:'#d72891',shape:'square'},
    {id:'icp',name:'iCPursuitNeuralUCB',short:'iCP',color:'#cf920e',shape:'diamond'}
  ],
  threats:[
    {id:'adaptive',name:'Adaptive',shape:'triangle',replay:{g:[79,77,82],exp:[71,67,74],cp:[77,74,83],icp:[81,80,85]},medium:{g:3.4,exp:2.2,cp:2.8,icp:3.7}},
    {id:'markov',name:'Markov',shape:'circle',replay:{g:[88,86,90],exp:[82,79,83],cp:[86,85,88],icp:[87,85,90]},medium:{g:1.9,exp:1.3,cp:1.7,icp:1.6}},
    {id:'baseline',name:'Baseline',shape:'cross',replay:{g:[91,92,93],exp:[85,86,87],cp:[90,91,93],icp:[92,93,94]},medium:{g:4.5,exp:2.7,cp:3.6,icp:4.3}},
    {id:'online',name:'OnlineAdaptive',shape:'diamond',replay:{g:[81,73,87],exp:[76,63,80],cp:[80,68,89],icp:[83,79,91]},medium:{g:0.15,exp:0.07,cp:0,icp:0}},
    {id:'stochastic',name:'Stochastic',shape:'square',replay:{g:[87,89,91],exp:[78,85,82],cp:[85,82,90],icp:[86,87,92]},medium:{g:4.25,exp:2.55,cp:3.2,icp:4.05}}
  ],
  reference:{name:'Illustrative Oracle',value:100,role:'Synthetic normalization reference'},
  scales:{replay:[60,100],medium:[0,5],delta:25,plane:25,mediumGap:2.5,mediumMargin:.4},
  sources:{notebook:'H-MABs_MasterDataset_VerificationHub',status:'Reference identified; real-data connection is pending',review:'ICNP RQ3b / Reviewer C',scope:'Policy, replay and threat comparisons; separate source contexts'}
});

// Synthetic preview retains its original strict evidence guard.
export class PreviewModel extends ComparisonModel {
  constructor(data=fixture){
    if(data.synthetic!==true)throw new Error('This UI review accepts illustrative data only');
    super(data);
  }
}
