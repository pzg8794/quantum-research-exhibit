// Isolated design fixture. No observations, targets, predictions or timings here
// were collected from research runs or fitted models. Never use as a feed fallback.
export const kernelFixture = {
  schema_version:1, domain:'ILLUSTRATIVE_KERNEL_DESIGN', synthetic:true,
  provenance:'Fabricated design predictions and timings; no model was trained.',
  design_sha256:'b7b8504b2eed278856d0ad80388cf35929d3326def8ca76b697e2b2162d1e125',
  noise:[0,.02,.05,.1,.2], coverage:[3,2,1], route_links:3,
  metrics:[{id:'mae',label:'MAE · lower is better'},{id:'rmse',label:'RMSE · lower is better'}],
  cases:[
    {id:'complete',label:'Complete fixture',omissions:[]},
    {id:'quantum-missing',label:'Quantum missing at σ .10',omissions:[{method:'quantum',noise:.1}]},
    {id:'reference-missing',label:'Reference missing at σ .10',omissions:[{method:'analytic',noise:.1}]}
  ],
  targets:[.35,.40,.45,.50,.55,.60,.65,.70,.75,.80,.85,.90],
  residual_pattern:[-1,.65,-.8,1,.7,-.9,.8,-.6,.9,-.7,.6,-.85],
  methods:[
    {id:'quantum',label:'Quantum-kernel SVR',short:'Quantum',role:'quantum',color_token:'blue',shape:'circle',base:.022,slope:.52,missing:.030,fit_seconds:18.4,predict_seconds:4.8},
    {id:'analytic',label:'Analytic plug-in',short:'Analytic',role:'analytic_reference',color_token:'green',shape:'diamond',base:0,slope:.85,missing:.047,fit_seconds:0,predict_seconds:.004},
    {id:'rbf',label:'RBF-SVR',short:'RBF-SVR',role:'classical',color_token:'purple',shape:'square',base:.014,slope:.47,missing:.026,fit_seconds:.12,predict_seconds:.006},
    {id:'ridge',label:'Ridge',short:'Ridge',role:'classical',color_token:'amber',shape:'triangle',base:.036,slope:.40,missing:.035,fit_seconds:.006,predict_seconds:.002},
    {id:'mean',label:'Training mean',short:'Mean',role:'classical',color_token:'gray',shape:'cross',constant:.62,fit_seconds:.001,predict_seconds:.001}
  ]
};
