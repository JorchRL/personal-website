(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();var e=.125,t=[.25,.5,1,2];function n(e){if(!t.includes(e))throw Error(`a cell of ${e} mm: the cell is one of ${t.join(`, `)} mm`)}function r(t){return n(t),Math.round(t/e)}function i(e){return Math.min(512,128*r(e))}var a=`grainHeightMm`,o=`grainSortedMm`,s=[{name:a,unit:`mm`,values:262144},{name:o,unit:`mm`,values:262144}],c=40,l=2026;function u(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var d=1.75;function f(e,t,n){let r=0;for(let i=0;i<e.length;i+=1)r+=n[i]=Math.exp(t*e[i]);r/=e.length;let i=0,a=0;for(let t=0;t<e.length;t+=1){let e=n[t]-r;i+=e*e,a+=e*e*e}return a/e.length/(i/e.length)**1.5}function p(e,t){let n=new Float64Array(Math.floor(e.length/13));for(let t=0;t<n.length;t+=1)n[t]=e[t*13];let r=new Float64Array(n.length),i=0,a=4,o=.8,s={a:0,miss:0};for(let e=0;e<30;e+=1){let c=f(n,o,r)-t;if(c<0?i=o:a=o,Math.abs(c)<1e-9)break;let l=e>0?o-c*(o-s.a)/(c-s.miss):NaN;s={a:o,miss:c},o=l>i&&l<a?l:(i+a)/2}return o}function m(e,t,n,r=512){let i=r,a=new Float32Array(i*i);if(!(e.grainRmsMm>0))return a;let o=u(n),s=i*t/e.grainSpacingMm,l=Math.min(s*Math.SQRT2,i/2),f=Math.max(1,Math.min(s/Math.SQRT2,l/2)),m=new Float64Array(i*i),h=i/2,g=new Float64Array(i),_=new Float64Array(i);for(let e=0;e<c;e+=1){let e=f*(l/f)**o(),t=Math.PI*o(),n=2*Math.PI*o(),r=Math.round(e*Math.cos(t)),a=Math.round(e*Math.sin(t));r===0&&a===0&&(r=1);for(let e=0;e<i;e+=1){let t=2*Math.PI*(r*e%i)/i;g[e]=Math.cos(t),_[e]=Math.sin(t)}for(let e=0;e<i;e+=1){let t=2*Math.PI*(a*e%i)/i+n,r=Math.cos(t),o=Math.sin(t),s=e*i;m[s]+=g[0]*r,m[s+h]+=g[h]*r;for(let e=1;e<h;e+=1){let t=g[e]*r,n=_[e]*o;m[s+e]+=t-n,m[s+i-e]+=t+n}}}let v=()=>{let e=0,t=0;for(let n=0;n<m.length;n+=1)e+=m[n],t+=m[n]*m[n];let n=e/m.length;return{mean:n,rms:Math.sqrt(t/m.length-n*n)}},y=v();for(let e=0;e<m.length;e+=1)m[e]=d*Math.tanh((m[e]-y.mean)/y.rms/d);if(e.grainSkew!==0){let t=p(m,Math.abs(e.grainSkew)),n=Math.sign(e.grainSkew);for(let e=0;e<m.length;e+=1)m[e]=n*Math.exp(n*t*m[e])}let{mean:b,rms:x}=v(),S=e.grainRmsMm/x;for(let e=0;e<m.length;e+=1)a[e]=(m[e]-b)*S;return a}function h(e,t=4){let n=t*t,r=new Float32Array(262144),i=new Float32Array(n),a=Math.min(128,512/t);for(let o=0;o<128;o+=1)for(let s=0;s<128;s+=1){if(s>=a||o>=a){let e=(o%a*128+s%a)*16,t=(o*128+s)*16;r.copyWithin(t,e,e+16);continue}for(let r=0;r<n;r+=1){let n=s*t+r%t&511,a=o*t+Math.floor(r/t)&511;i[r]=e[a*512+n]}i.sort();let c=(o*128+s)*16;if(n<=16)for(let e=0;e<16;e+=1)r[c+e]=i[Math.floor(e*n/16)];else{let e=n/16;for(let t=0;t<16;t+=1){let n=0;for(let r=t*e;r<(t+1)*e;r+=1)n+=i[r];r[c+t]=n/e}}}return r}function g(e,t){return(t&511)*512+(e&511)}function _(t,n,a=l){let o=i(n),s=m(t,e,a,o),c=s;if(o<512){c=new Float32Array(262144);for(let e=0;e<512;e+=1)for(let t=0;t<512;t+=1)c[e*512+t]=s[e%o*o+t%o]}let u=0;for(let e of c)e>u&&(u=e);return v.size>=8&&v.clear(),v.set(y(t,n,a),u),{heightMm:c,sortedMm:h(c,r(n)),plateauMm:u}}var v=new Map,y=(e,t,n)=>[e.grainRmsMm,e.grainSpacingMm,e.grainSkew,t,n].join();function b(e,t,n=l){return v.get(y(e,t,n))??_(e,t,n).plateauMm}function x(e){let t=new Float32Array(524288);for(let n=0;n<512;n+=1)for(let r=0;r<512;r+=1){let i=n*512+r,a=Math.floor(n/4)*128+Math.floor(r/4),o=n%4*4+r%4;t[2*i]=e.heightMm[i],t[2*i+1]=e.sortedMm[a*16+o]}return t}var S=`surface water`,C=`wettedShare`,w=`surfaceStepStats`,T={name:w,unit:`count`,values:4},E=`dryPaintMm`,D={name:E,unit:`mm`,valuesPerCell:2},O=.99,ee=1.4,te=e=>e.map(e=>.001/e.densityGPerCm3),k=.001/ee,ne=[{name:`synthetic ultramarine`,colourIndex:`PB29`,diameterUm:1.8,flocDiameterUm:10,densityGPerCm3:2.35,staining:.5,vehicleActivity:1,tubePaintGPerL:820,transparency:4,absorptionM2PerG:.44,scatteringM2PerG:.00223,driedScatterShare:.032},{name:`quinacridone red`,colourIndex:`PR209`,diameterUm:.1,densityGPerCm3:1.5,staining:.75,vehicleActivity:1,tubePaintGPerL:240,transparency:3,absorptionM2PerG:6.39,scatteringM2PerG:.0168,driedScatterShare:.024},{name:`burnt sienna`,colourIndex:`PBr7`,diameterUm:2,densityGPerCm3:3.5,staining:.66,vehicleActivity:1,tubePaintGPerL:1400,transparency:1.8,absorptionM2PerG:14.2,scatteringM2PerG:.0609,driedScatterShare:.083},{name:`hansa yellow`,colourIndex:`PY97`,diameterUm:.255,densityGPerCm3:1.39,staining:.8,vehicleActivity:1,tubePaintGPerL:350,transparency:2,absorptionM2PerG:84.9,scatteringM2PerG:.0921,driedScatterShare:.049},{name:`lunar black`,colourIndex:`PBk11`,diameterUm:.3,flocDiameterUm:40,densityGPerCm3:4.6,staining:.5,vehicleActivity:1,tubePaintGPerL:2070,transparency:2,absorptionM2PerG:.28,scatteringM2PerG:.0255,driedScatterShare:0},{name:`titanium white`,colourIndex:`PW6`,diameterUm:.25,densityGPerCm3:4,staining:.5,vehicleActivity:1,tubePaintGPerL:1600,transparency:1,absorptionM2PerG:.00168,scatteringM2PerG:.344,driedScatterShare:.04}],A=ne.length,j={pigments:ne,liftRatePerS:.5,gumReleaseTimeS:5,gumSetTimeS:1,poreBlockMm:.001,driedVeilShare:.35,peakDrainS:60,flocSolidFraction:.3,restingShearFactor:.13};function M(e){return e.viscosityMm2PerS*1e-6*e.densityKgPerM3}function re(e,t,n){let r=(e.flocDiameterUm===void 0?1:n.flocSolidFraction)*(e.densityGPerCm3*1e3-t.densityKgPerM3),i=(e.flocDiameterUm??e.diameterUm)*1e-6;return r*(t.gravityMmPerS2/1e3)*i*i/(18*M(t))*1e3}function ie(e,t,n){let r=e.densityGPerCm3*1e3-t.densityKgPerM3,i=e.diameterUm*1e-6/2;return n.restingShearFactor*i*r*(t.gravityMmPerS2/1e3)}function N(e,t){if(t.pigments.length!==A)throw Error(`${t.pigments.length} pigments given, the palette has ${A}`);let n=new Float32Array(48);return t.pigments.forEach((r,i)=>n.set([re(r,e,t),r.staining*e.stainHoldShare,ie(r,e,t),t.liftRatePerS*(1-r.staining*e.stainHoldShare)],i*4)),n}var P=`depositSetFraction`,F={name:P,unit:`0–1`,valuesPerCell:1},I=`unsweptShare`,L={name:I,unit:`0–1`,valuesPerCell:1},R={name:`settleLift`,summary:`grains sink out of the water at their Stokes speed, more of them where the grain holds it deeper; as the water falls below the paper's peaks it sweeps the loose ones there into the pits; flowing water lifts the loose part again; the gum sets them as the paper dries and lets go under water; dry paint under it fills the pits`,reads:[`surfaceWaterMm`,`surfaceFluxMm2PerS`,`paperWaterMm`,`wettedShare`,P,I,`suspendedPigmentGPerM2`,`depositedPigmentGPerM2`,`pitPigmentGPerM2`,o,`vehicleGPerM2`,E],writes:[`suspendedPigmentGPerM2`,`depositedPigmentGPerM2`,`pitPigmentGPerM2`,P,I],dries:!0,needs:[{role:S,sameStage:!1}]};function z(e,t){let n=e.grainSpacingMm/4,r=.001*M(e)/(e.surfaceTensionNPerM*t.peakDrainS);return n**2*Math.sqrt(3*r)}var B=`vehicleGPerM2`,V={name:B,unit:`g/m²`,valuesPerCell:1},H=`surfaceCoverage`,U={name:H,unit:`0–1`,valuesPerCell:1};function W(e,t){let n=t.grainRmsMm>0?t.mixingGrains*t.grainSpacingMm:0;return Math.max(0,n/e-.5)}var G={name:`transport`,summary:`pigment, the paint's vehicle and what of it covers the surface ride the water that just moved`,reads:[`surfaceWaterMm`,`surfaceFluxMm2PerS`,`suspendedPigmentGPerM2`,B,H,P,w,C],writes:[`suspendedPigmentGPerM2`,B,H],needs:[{role:S,sameStage:!0}],tiled:!0},ae=[{name:`Arches cold press 300`,fibre:`cotton`,surface:`cold press`,basisWeightGPerM2:300,thicknessMm:.6,sorptivityMmPerSqrtS:.003,contactAngleDryDeg:100,capillaryDiffusivitySatMm2PerS:.02,capillaryDiffusivityExponent:2.5,surfaceLayerMm:.02,stainHoldShare:1,grainRmsMm:.02,grainSpacingMm:.9,grainSkew:-1},{name:`Arches hot press 300`,fibre:`cotton`,surface:`hot press`,basisWeightGPerM2:300,thicknessMm:.47,sorptivityMmPerSqrtS:.002,contactAngleDryDeg:95,capillaryDiffusivitySatMm2PerS:.015,capillaryDiffusivityExponent:2.5,surfaceLayerMm:.015,stainHoldShare:1,grainRmsMm:.005,grainSpacingMm:.2,grainSkew:0},{name:`Arches rough 300`,fibre:`cotton`,surface:`rough`,basisWeightGPerM2:300,thicknessMm:.65,sorptivityMmPerSqrtS:.004,contactAngleDryDeg:105,capillaryDiffusivitySatMm2PerS:.02,capillaryDiffusivityExponent:2.5,surfaceLayerMm:.02,stainHoldShare:1,grainRmsMm:.04,grainSpacingMm:2,grainSkew:-1},{name:`student cold press 300`,fibre:`wood`,surface:`cold press`,basisWeightGPerM2:300,thicknessMm:.46,sorptivityMmPerSqrtS:.0035,contactAngleDryDeg:120,capillaryDiffusivitySatMm2PerS:.02,capillaryDiffusivityExponent:2.5,surfaceLayerMm:.02,stainHoldShare:1,grainRmsMm:.01,grainSpacingMm:.8,grainSkew:-.5}],oe=[{name:`porcelain`,fibre:`glaze`,surface:`glazed`,basisWeightGPerM2:0,thicknessMm:0,sorptivityMmPerSqrtS:0,contactAngleDryDeg:25,capillaryDiffusivitySatMm2PerS:0,capillaryDiffusivityExponent:2.5,surfaceLayerMm:0,stainHoldShare:0,grainRmsMm:0,grainSpacingMm:1,grainSkew:0}],K=ae[0];function q(e){return{basisWeightGPerM2:e.basisWeightGPerM2,thicknessMm:e.thicknessMm,sorptivityMmPerSqrtS:e.sorptivityMmPerSqrtS,contactAngleDryDeg:e.contactAngleDryDeg,capillaryDiffusivitySatMm2PerS:e.capillaryDiffusivitySatMm2PerS,capillaryDiffusivityExponent:e.capillaryDiffusivityExponent,surfaceLayerMm:e.surfaceLayerMm,stainHoldShare:e.stainHoldShare,grainRmsMm:e.grainRmsMm,grainSpacingMm:e.grainSpacingMm,grainSkew:e.grainSkew}}var se=9806.65,J=1.0034,Y={gravityMmPerS2:se,viscosityMm2PerS:J,dryDepthMm:1e-4,surfaceTensionNPerM:.07275,densityKgPerM3:998.2,residualFilmMm:.001,washTensionLossNPerM:5e-4,tensionLossCapNPerM:.025,tensionHalfLossGPerL:1,surfaceFillLPerGPerS:.005,mixingGrains:1,fibreDensityGPerCm3:1.5,...q(K),airTemperatureC:20,relativeHumidity:.5,airSpeedMPerS:0,vapourDiffusivityMm2PerS:24.2,tiltRightDownDeg:0,tiltNearDownDeg:0};function ce(e){let t=e.tiltRightDownDeg*Math.PI/180,n=e.tiltNearDownDeg*Math.PI/180,r=e.gravityMmPerS2;return{squareMmPerS2:r*Math.cos(t)*Math.cos(n),rightMmPerS2:r*Math.sin(t),nearMmPerS2:r*Math.cos(t)*Math.sin(n)}}function le(e){return e.thicknessMm>0?(1-e.basisWeightGPerM2/1e3/e.thicknessMm/e.fibreDensityGPerCm3)*e.thicknessMm:0}function X(e){let t=ce(e).squareMmPerS2/1e3;return 1e3*Math.sqrt(e.surfaceTensionNPerM/(e.densityKgPerM3*t))}function ue(e,t){let n=Math.min(1,Math.max(0,e/pe(de(t)))),r=t.contactAngleDryDeg*Math.PI/180*(1-n);return 2*X(t)*Math.sin(r/2)}function de(e){return e.thicknessMm>0?le(e)*e.surfaceLayerMm/e.thicknessMm:0}var fe=1e30,pe=e=>e>0?e:fe;function me(e){let t=e.airTemperatureC,n=.61078*Math.exp(17.27*t/(t+237.3))*(1-e.relativeHumidity);return(.089+.0782*e.airSpeedMPerS)*n/2454/e.densityKgPerM3*1e3}var he=1e3;function Z(e){return e.washTensionLossNPerM*(16+e.tensionHalfLossGPerL)/16}var Q=Math.fround,ge=`brushDragMmPerS`,_e={name:ge,unit:`s, mm, mm, s, s`,valuesPerCell:5},ve={name:C,unit:`0–1`,valuesPerCell:1},ye=1/16;function be(e,t){return e.map(e=>+(e>t))}function xe(e,t){return Math.fround(e/t.densityKgPerM3*1e9)}function Se(e,t,n,r=0){if(!(e>n.dryDepthMm))return 0;let i=Q(Math.max(t,0)/e),a=Math.max(r,Q(i/Q(i+Q(n.tensionHalfLossGPerL))));return Math.min(Q(Q(Q(xe(Z(n),n))*a)*e),Q(xe(n.tensionLossCapNPerM,n)*e))}function Ce(e,t,n,r,i){let a=0;for(let o=0;o<e.length;o+=1)a=Math.max(a,Se(e[o],Q(Q(1-n[o])*t[o]),i,r[o]));return a}var we=.5;function Te(e){return e<=we?3:4}function Ee(e){return e<=we?8:1}function De(e,t,n){return Q(Q(Q(3*Q(Math.abs(e)))*Q(t*t))/Q(Q(1)*Q(n)))}function Oe({maxVehiclePullBoundMm4PerS2:e=0,cellMm:t,params:n},r){return e>0&&r>0?r<=.5*n.viscosityMm2PerS*t*t/(2*e)?0:1:0}var ke=.019,Ae={name:`surfaceFlow`,summary:`water flows downhill over the paper, is pulled level by its surface tension, dragged from paint toward clear water and along under moving bristles, slowed by its viscosity: its level at the step's end solved by multigrid, one substep at any speed`,reads:[`surfaceWaterMm`,`surfaceFluxMm2PerS`,`paperWaterMm`,o,B,H,P,ge,C],writes:[`surfaceWaterMm`,`surfaceFluxMm2PerS`,C,H,w],stepValue:Oe,tiled:!0,role:S},je=`brushLoad`,Me=e=>5+3*e,Ne=e=>(e.length-5)/3,Pe=e=>1+2*e,Fe=e=>3+3*e,Ie=e=>4+3*e;function Le(e,t){let n=Ne(e),r=Math.fround(Math.min(1,Math.max(0,t.keptShare))),i=Math.fround(e[0]*r),a=Math.fround(t.fillToMl*he),o=Math.fround(t.capacityMl*he),s=Math.fround(t.wickedSquare??0);if(s>0&&o>0){let e=Math.fround(i/o);a=Math.max(a,Math.fround(o*Math.fround(Math.sqrt(Math.min(1,Math.fround(Math.fround(e*e)+s))))))}let c=Math.fround(Math.max(0,a-i));e[0]=i+c;for(let i=0;i<n;i+=1)e[1+i]=Math.fround(e[1+i]*r)+Math.fround(c*Math.fround(t.pigmentGPerL[i]??0)),e[1+n+i]=Math.fround(e[1+n+i]*r);let l=Fe(n);e[l]=Math.fround(e[l]*r)+Math.fround(c*Math.fround(t.vehicleGPerL));let u=Ie(n);e[u]=c>0?0:Math.fround(e[u]*r);let d=Math.fround((t.coatMl??0)*he),f=Pe(n);e[f]=d,e[f+1]=Math.fround(d*Math.fround(t.vehicleGPerL));for(let r=0;r<n;r+=1)e[f+2+r]=Math.fround(d*Math.fround(t.pigmentGPerL[r]??0))}var Re=e=>({capacityMl:e.capacityMl,keptShare:1-Math.min(1,Math.max(0,e.exchangedFraction)),fillToMl:e.capacityMl,pigmentGPerL:e.pigmentGPerL,vehicleGPerL:e.vehicleGPerL??0});function ze(e,t){return{waterMl:e[0]/he,beadMl:(e[Pe(Ne(e))]??0)/he,capacityMl:t,pigmentG:Array.from(e.subarray(1,1+Ne(e)),e=>e*1e-6),vehicleG:(e[Fe(Ne(e))]??0)*1e-6}}var Be=[{name:`tea`,waterParts:150},{name:`coffee`,waterParts:60},{name:`milk`,waterParts:3},{name:`cream`,waterParts:1}],Ve=(e,t)=>Math.exp(t.viscosityExponent*Math.min(1,Math.max(0,e)));function He(e,t){let n=Math.fround,r=n(n(t.viscosityExponent)*n(t.crowdedPaintFraction));return e>r?n(r+n(n(t.shearThinningIndex)*n(e-r))):e}function Ue(e){return e.map(e=>490/e.tubePaintGPerL)}function We(e){let t=Ue(e);return e.map((e,n)=>t[n]*(e.vehicleActivity-1))}var Ge=e=>e.map(e=>1/e.tubePaintGPerL);function Ke(e,t,n,r,i){if(!(e>0)||!(t>0))return 0;let a=0,o=0;for(let e=0;e<n.length;e+=1){let t=Math.max(0,n[e]);a+=t*(i[e]??0),o+=t*(r[e]??0)}let s=a>0&&o>0?o/a:490;return Math.min(1,t/e/s)}function qe(e,t,n){let r=Ne(e);return Ke(e[0],e[Fe(r)],e.subarray(1,1+r),t,n)}function Je(e){return e[0]>0?e[Fe(Ne(e))]/e[0]:0}var Ye=(e,t)=>e.reduce((e,n,r)=>e+n*(t[r]??0),0),Xe=`touchReachMm`,Ze=`touchedShare`,Qe=`peakPigmentGPerM2`,$e={name:`brushExchange`,summary:`the brush and the paper trade water, pigment and the paint's vehicle where the bristles touch, moving bristles stir the loose deposit back into the water and drag the wet film along, the brush's tip swaps colour with the wet paint it crosses, and the front sweeps the water it overtakes into a bead it leaves where it lifts`,reads:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,je,o,a,Xe,Ze,Qe,`depositedPigmentGPerM2`,`pitPigmentGPerM2`,P,B,C],writes:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,je,Xe,Ze,Qe,`depositedPigmentGPerM2`,`pitPigmentGPerM2`,P,B,C]};function et(e,t,n){return e.durationS??t/Math.max(1,n)}function tt(e,t,n){return e.durationS===void 0?Math.max(0,e.speedMmPerS*et(e,t,n)):Math.hypot(e.sweepXMm,e.sweepYMm)}function nt(e,t,n){return e/(2*t)*Math.log(Math.min(1,Math.max(1e-6,n.filmSplitShare)))}function rt(e,t){return e>0?e/t.stirLengthMm:0}function it(e){return 540/e}function at(e,t){return e>0?t.abrasionPerStirLength*e/t.stirLengthMm:0}function ot(e,t){return e.pigments.map(e=>it(e.diameterUm)/t.bristleFrictionCoefficient)}function st(e,t,n){return e>0?-Math.expm1(-e/t.stirSpeedMmPerS/n.gumReleaseTimeS):0}function ct(e,t){return e>0&&t>0?e/(2*t):0}function lt(e){return 1e3*e.surfaceTensionNPerM}function ut(e){return X(e)/Math.SQRT2}function dt(e,t,n){return e>0&&t>0?e/(2*t)*Math.log(1-Math.min(.999999,Math.max(0,n.tipSwapShare))):0}var ft=e=>e.filmSplitShare*e.hairLayerWaterMm,pt=e=>3+2/e.bundlePoreSizeIndex;function mt(e,t){return e>0?Math.exp(-t.tipRefillPerS*e):1}function ht(e){return[{name:Xe,unit:`mm`,valuesPerCell:1,perTexel:!0},{name:Ze,unit:`0–1`,valuesPerCell:1},{name:Qe,unit:`g/m²`,valuesPerCell:e}]}function gt(e,t,n){let i=Math.fround,a=r(n.cellMm),o=a*a,s=i(t.plateauMm);return Float32Array.from({length:n.nx*n.ny},(r,c)=>{let l=c%n.nx*a,u=Math.floor(c/n.nx)*a,d=0;for(let n=0;n<o;n+=1){let r=e[c*o+n];if(!(r>0))continue;let f=g(l+n%a,u+Math.floor(n/a));t.heightMm[f]>=i(s-r)&&(d+=1)}return d/o})}function _t(e,t,n){let r=Math.fround,i=r(Math.hypot(r(e),r(t))/r(n));return i>0?Math.min(8,Math.ceil(i)):0}function vt(e,t){return Math.max(1,Math.ceil(e/Math.max(1,t)))}function yt(e,t){return e.bands?Math.max(1,r(t)/2):1}function bt(e,t){return e>0?e>=1?0:t.brushEntryPressurePa*(e**(-1/t.bundlePoreSizeIndex)-1):1/0}function xt(e,t,n){return(1+Tt(e,t)/n.brushEntryPressurePa)**+-n.bundlePoreSizeIndex}function St(e,t){return e.surfaceTensionNPerM/t.brushEntryPressurePa*1e3}function Ct(e,t){return 1.34*(t.viscosityMm2PerS*1e-6*t.densityKgPerM3*e*.001/t.surfaceTensionNPerM)**(2/3)}function wt(e){if(!(e.grainRmsMm>0&&e.grainSpacingMm>0))return 0;let t=2*e.grainRmsMm*.001,n=2*Math.PI/(e.grainSpacingMm*.001);return e.surfaceTensionNPerM*t*n*n}function Tt(e,t){return t.densityKgPerM3*(t.gravityMmPerS2/1e3)*(e/1e3)}function Et(e,t,n,r){return Tt(t,n)-bt(e,r)}function Dt(e,t){return t.bundleConductanceMmPerSPerPa*J/e.viscosityMm2PerS}function Ot(e,t){return t>0?Math.min(1e9,2*e/t):0}function kt(e,t){let n=Math.min(Math.PI-.001,Math.max(1e-6,t.contactAngleDryDeg*Math.PI/180)),r=Math.sin(n),i=e*(n-r*Math.cos(n))/(2*r*r);return Math.min(i,ue(0,t))}function At(e,t,n){return kt(e,t)*(4-2*n.bristleDragShare)/4}function jt(e,t,n,r,i,a,o=1,s=0){return Math.min(At(e,i,a),Math.max(Ft(t,r,i,a,o)*Ot(e,n),Pt(e,s,t,n,r,i,a,o)))}function Mt(e,t,n,r,i){if(!(n>0&&t>0&&e>0))return 0;let a=r.viscosityMm2PerS*1e-6*r.densityKgPerM3;return i.filmSplitShare*Math.sqrt(i.rideLoadFactor*a*n*2*e/t)}function Nt(e,t){return t>0?Math.min(1,Math.max(0,e/t)):0}function Pt(e,t,n,r,i,a,o,s=1){let c=Mt(e,t,r,a,o)*Math.exp(.5*He(Math.log(s),o));return c>0?Nt(Et(n,i,a,o),Tt(i,a))*c:0}function Ft(e,t,n,r,i=1){let a=Math.max(0,Et(e,t,n,r));return Dt(n,r)*a/i}async function It(e,t,n){let r=e.createShaderModule({label:n,code:t});return await Lt(r,n),r}async function Lt(e,t){let n=await e.getCompilationInfo(),r=n.messages.filter(e=>e.type===`error`);for(let e of n.messages)e.type!==`error`&&console.warn(`${t}.wgsl:${e.lineNum}:${e.linePos} ${e.type}: ${e.message}`);if(r.length>0){let e=r.map(e=>`${t}.wgsl:${e.lineNum}:${e.linePos} ${e.message}`);throw Error(`WGSL compile failed\n${e.join(`
`)}`)}}async function Rt(e,t,n){let r=Promise.all(n);return r.catch(()=>{}),await Lt(e,t),r}function zt(e,t,n,r=1){return e.createBuffer({label:t,size:n.nx*n.ny*r*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})}function Bt(e,t,n){return e.createBuffer({label:t,size:n,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}function Vt(e,t,n,r=[`main`],i=`auto`){let a=e.createShaderModule({label:n,code:t});return Rt(a,n,r.map(t=>e.createComputePipelineAsync({label:`${n} ${t}`,layout:i,compute:{module:a,entryPoint:t}})))}function Ht(e,t){e.dispatchWorkgroups(Math.ceil(t.nx/8),Math.ceil(t.ny/8))}function Ut(e,t){e.dispatchWorkgroups(Math.ceil(t.nx*t.ny/64))}var Wt=3;function Gt(e,t,n,r,i){let a=Array.from({length:Wt},(n,i)=>({buffer:e.createBuffer({label:`${t} staging ${i}`,size:r,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),state:`free`,tag:-1})),o=!1;return{poll(){for(let e of a)e.state===`recorded`&&(e.state=`mapping`,e.buffer.mapAsync(GPUMapMode.READ).then(()=>{let t=new Float32Array(e.buffer.getMappedRange().slice(0));e.buffer.unmap(),o||i(t,e.tag)}).catch(()=>{}).finally(()=>{o||(e.state=`free`)}))},get free(){return a.some(e=>e.state===`free`)},record(e,t){let i=a.find(e=>e.state===`free`);i&&(e.copyBufferToBuffer(n,0,i.buffer,0,r),i.state=`recorded`,i.tag=t)},destroy(){o=!0;for(let e of a)e.buffer.destroy()}}}var Kt=`// The one change to the brush's load: it keeps a share of what it holds
// (water, pigment and vehicle alike, so the concentrations stay), then takes
// up the source's liquid, with its vehicle, until it holds fillToMm3; the
// tip's difference is kept in proportion. A dip, a rinse, a blot and a set are this with other numbers
// (actions.ts). Twin: changeLoad in load.ts.

struct Dip {
  fillToMm3: f32, // nothing is taken up past this
  kept: f32, // the share of its own liquid the brush keeps
  pigmentCount: u32,
  pigmentGPerL: array<vec4f, 3>, // the source's, pigment k at [k / 4][k % 4]; maxPigments / 4 (pigment/palette.ts)
  vehicleGPerL: f32, // the source's dissolved vehicle
  capacityMm3: f32,
  wickedSquare: f32, // Washburn's s² a swirl adds (load.ts); 0: fill to fillToMm3
  coatMm3: f32, // the coat on the head (coat.ts): into the bead, of the source
};

@group(0) @binding(0) var<uniform> d: Dip;
@group(0) @binding(1) var<storage, read_write> brushLoad: array<f32>; // mm³, µg per pigment, the tip's difference per pigment, the bead, the hairs' vehicle, the face's want of water (load.ts)

@compute @workgroup_size(1)
fn main() {
  let waterMm3 = brushLoad[0] * d.kept;
  var fillToMm3 = d.fillToMm3;
  if (d.wickedSquare > 0.0 && d.capacityMm3 > 0.0) {
    let s = waterMm3 / d.capacityMm3;
    fillToMm3 = max(fillToMm3, d.capacityMm3 * sqrt(min(1.0, s * s + d.wickedSquare)));
  }
  let addedMm3 = max(0.0, fillToMm3 - waterMm3);
  brushLoad[0] = waterMm3 + addedMm3;
  for (var k = 0u; k < d.pigmentCount; k += 1u) {
    brushLoad[1u + k] = brushLoad[1u + k] * d.kept + addedMm3 * d.pigmentGPerL[k / 4u][k % 4u];
    brushLoad[1u + d.pigmentCount + k] *= d.kept;
  }
  let v = 3u + 3u * d.pigmentCount;
  brushLoad[v] = brushLoad[v] * d.kept + addedMm3 * d.vehicleGPerL;
  // What it takes up comes in at the face: it wants none then.
  brushLoad[v + 1u] = select(brushLoad[v + 1u] * d.kept, 0.0, addedMm3 > 0.0);
  // The bead goes first (into the well, the jar or the towel); the coat,
  // if any, takes its place.
  let b = 1u + 2u * d.pigmentCount;
  brushLoad[b] = d.coatMm3;
  brushLoad[b + 1u] = d.coatMm3 * d.vehicleGPerL;
  for (var k = 0u; k < d.pigmentCount; k += 1u) {
    brushLoad[b + 2u + k] = d.coatMm3 * d.pigmentGPerL[k / 4u][k % 4u];
  }
}
`;async function qt(e,t){let[n]=await Vt(e,Kt,`brush dip`),r=new ArrayBuffer(80),i=new Float32Array(r),a=new Uint32Array(r),o=Bt(e,`brush dip`,r.byteLength),s=e.createBindGroup({label:`brush dip`,layout:n.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:o}},{binding:1,resource:{buffer:t}}]}),c=new Float32Array(Me(A)),l=-1,u=Gt(e,`brush load`,t,c.byteLength,(e,t)=>{t<l||(l=t,c=e)});return{get latest(){return c},get latestStep(){return l},poll:()=>u.poll(),change(t,c){i[0]=c.fillToMl*he,i[1]=Math.min(1,Math.max(0,c.keptShare)),a[2]=A;for(let e=0;e<A;e+=1)i[4+e]=c.pigmentGPerL[e]??0;i[16]=c.vehicleGPerL,i[17]=c.capacityMl*he,i[18]=Math.min(c.wickedSquare??0,3e38),i[19]=(c.coatMl??0)*he,e.queue.writeBuffer(o,0,r);let l=t.beginComputePass({label:`brush dip`});l.setPipeline(n),l.setBindGroup(0,s),l.dispatchWorkgroups(1),l.end()},record:(e,t)=>u.record(e,t),destroy(){u.destroy(),o.destroy()}}}var Jt={name:`sable`,stiffnessPerAreaN:.73,lateralStiffnessNPerMm:.03,internalFrictionNMm:.01,waterMlPerCm3:.55,brushEntryPressurePa:200,splitSaturation:.46,cohesionGoneSaturation:.4},Yt={name:`squirrel`,stiffnessPerAreaN:.22,lateralStiffnessNPerMm:.009,internalFrictionNMm:.03,waterMlPerCm3:.55,brushEntryPressurePa:150,splitSaturation:.41,cohesionGoneSaturation:.31},Xt={name:`synthetic`,stiffnessPerAreaN:1.1,lateralStiffnessNPerMm:.045,internalFrictionNMm:.005,waterMlPerCm3:.22,brushEntryPressurePa:250,splitSaturation:.52,cohesionGoneSaturation:.47},Zt={name:`hog`,stiffnessPerAreaN:2.8,lateralStiffnessNPerMm:.11,internalFrictionNMm:.01,waterMlPerCm3:.3,brushEntryPressurePa:100,splitSaturation:.56,cohesionGoneSaturation:.35},Qt=[Jt,Yt,Xt,Zt,{name:`goat`,stiffnessPerAreaN:.32,lateralStiffnessNPerMm:.013,internalFrictionNMm:.04,waterMlPerCm3:.43,brushEntryPressurePa:130,splitSaturation:.41,cohesionGoneSaturation:.27}],$t={bundlePoreSizeIndex:3,hairLayerWaterMm:.028,faceWaterShare:.1,bundleConductanceMmPerSPerPa:.018,reachComplianceMmPerPa:1e-5,waterWickS:.3,bristleFrictionCoefficient:.3,abrasionPerStirLength:.014,tipWaterShare:.05,tipSwapShare:.5,tipRefillPerS:.2,bristleDragShare:1,filmSplitShare:.5,viscosityExponent:11,crowdedPaintFraction:.25,shearThinningIndex:.5,fullContactPa:100,stirLengthMm:.9,stirSpeedMmPerS:20,rideLoadFactor:1.2},en=(e,t)=>({...t,brushEntryPressurePa:e.brushEntryPressurePa,cohesionGoneSaturation:e.cohesionGoneSaturation}),tn=en(Jt,$t);function nn(e,t,n,r){let{texels:i,sizeMm:a,pressurePa:o}=r;if(!(i>=1&&i<=32)||o.length!==i*i)throw Error(`a contact patch is n × n texels, n up to 32`);if(!(a>0&&a<=40))throw Error(`a contact patch is up to 40 mm wide`);let s=r.bands&&r.bands.bands.length>0?r.bands:null;if(s&&(s.bands.length>8||s.across.length!==i*i||s.along.length!==i*i))throw Error(`a patch has up to 8 bands, placed per texel`);let c=a/i,l=Math.cos(r.angleRad),u=Math.sin(r.angleRad),d=0,f=0,[p,m,h,g]=[1/0,-1/0,1/0,-1/0];if(o.forEach((e,t)=>{if(!(e>0))return;let n=s?rn(s,s.across[t],s.along[t]).share:1;d+=1,f+=e*n;let r=(t%i+.5-i/2)*c,a=(Math.floor(t/i)+.5-i/2)*c;p=Math.min(p,l*r-u*a),m=Math.max(m,l*r-u*a),h=Math.min(h,u*r+l*a),g=Math.max(g,u*r+l*a)}),p>m)return null;let _=r.motionMmPerS??r.velocityMmPerS,v=r.durationS??0,y=Math.fround(_.x*v),b=Math.fround(_.y*v),x=Math.min(16,Math.max(1,Math.ceil(Math.hypot(y,b)/(c/4)))),S=c*(Math.abs(l)+Math.abs(u)),{x:C,y:w}=r.centreMm,T=Math.max(0,Math.floor((Math.min(C,C-y)+p-S)/n)),E=Math.min(e-1,Math.floor((Math.max(C,C-y)+m+S)/n)),D=Math.max(0,Math.floor((Math.min(w,w-b)+h-S)/n)),O=Math.min(t-1,Math.floor((Math.max(w,w-b)+g+S)/n));return E<T||O<D?null:{i0:T,j0:D,ni:E-T+1,nj:O-D+1,centreXMm:r.centreMm.x,centreYMm:r.centreMm.y,cosA:l,sinA:u,sizeMm:a,texels:i,pressurePa:o,bands:s,speedMmPerS:Math.hypot(r.velocityMmPerS.x,r.velocityMmPerS.y),velocityXMmPerS:(r.motionMmPerS??r.velocityMmPerS).x,velocityYMmPerS:(r.motionMmPerS??r.velocityMmPerS).y,capacityMl:r.capacityMl,headMm:r.headMm,layerHeadMm:r.layerHeadMm??r.headMm,contactRadiusMm:Math.sqrt(d*c*c/Math.PI),meanPressurePa:r.forceN===void 0?f/d:r.forceN*1e6/(d*c*c),...r.durationS===void 0?{}:{durationS:r.durationS},sweepXMm:y,sweepYMm:b,sweepSamples:x}}function rn(e,t,n){let r=Math.fround,i=Math.min(1,Math.max(-1,r(t))),a=r(n),o=r(e.opening),s=r(e.edge),c=(e,t,n)=>{let i=r(a-r(e));if(!(i>0))return 0;let s=r(i/r(1-r(e)));return r(r(r(t)*Math.min(1,r(i/o)))+r(r(n)*r(s*s)))},l=(e,t)=>{if(t===0)return 1;let n=Math.min(1,r(e/Math.min(Math.abs(t),s)));return r(r(n*n)*r(3-r(2*n)))},u=0,d=1;for(let t of e.bands){let e=c(t.leftFrom,t.leftGap,t.leftPoint),n=c(t.rightFrom,t.rightGap,t.rightPoint),a=r(i-r(r(t.left)+e)),o=r(r(r(t.right)-n)-i);if(a<0||o<0)continue;let s=Math.min(l(a,e),l(o,n));s>u&&(u=s,d=r(t.film))}return{share:u,film:d}}var an=1.5;function on(){let e=new Map,t=[],n=-1,r=0,i=t=>{let n=0;for(let[r,i]of e)r>t&&(n=Math.max(n,i));return n};return{addTopUp(t,n){n>0&&e.set(t,Math.max(e.get(t)??0,n))},addReading(i,a){t.push({stepIndex:i,maxDepthMm:a}),i>n&&(n=i,r=a);let o=n-30;for(let e=t.length-1;e>=0;--e)t[e].stepIndex<o&&t.splice(e,1);for(let t of e.keys())t<=n&&e.delete(t)},boundMm(){if(t.length===0)return an*i(-1);let e=an*i(n);for(let n of t)e=Math.max(e,an*n.maxDepthMm);return e},get latestMm(){return r}}}function sn(e,t,n,r){let i=t.map(e=>{let t=1/0,i=1/0,a=!1,o=!1;for(let s of e.solvers){let e=n[s];e.stableDtS&&(o=!0,t=Math.min(t,e.stableDtS(r))),e.maxSubsteps!==void 0&&(i=Math.min(i,e.maxSubsteps)),e.pingPong&&(a=!0)}return{limitS:t,cap:i,even:a,substepped:o}}),a=Math.max(0,e);for(let{limitS:e,cap:t}of i)a=Math.min(a,t*e);let o={};return{dtS:a,stages:t.map((e,t)=>{let{limitS:s,even:c,substepped:l}=i[t],u=c?2*Math.max(1,Math.ceil(a/s/2)):Math.max(1,Math.ceil(a/s));for(let t of e.solvers){let e=n[t].stepValue?.(r,a/u);e!==void 0&&(o[t]=e)}return{name:e.name,solvers:e.solvers,substepped:l,substeps:u,dtS:a/u}}),values:o}}var cn=1.5,ln=(e,t)=>t>0?Math.max(0,e)/t:1/0,un=(e,t,n)=>({exchangedFraction:1-(1-t.wellExchangedFraction)**e,wickedPerSwirl:ln(t.swirlS*e,n)});function dn(e,t,n,r){let i=Math.max(0,r.radiusMm),a=Math.max(0,Math.floor((r.xMm-i)/n)),o=Math.max(0,Math.floor((r.yMm-i)/n)),s=Math.min(e,Math.ceil((r.xMm+i)/n)),c=Math.min(t,Math.ceil((r.yMm+i)/n));return s<=a||c<=o?null:{...r,i0:a,j0:o,ni:s-a,nj:c-o}}var fn={name:`brushSwirl`,summary:`a brush pressed into a pool and swirled trades its liquid with the pool under its head and fills up from it`,reads:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,je,P,B],writes:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,je,B]},pn=.13;function mn(e,t,n){let{rightMmPerS2:r,nearMmPerS2:i}=ce(n),a=e=>Math.fround(pn*X(n)*n.gravityMmPerS2/Math.abs(e));return{column:r<0?0:e-1,row:i<0?0:t-1,columnHoldsMm:a(r),rowHoldsMm:a(i)}}var hn={name:`edgeDrip`,summary:`paint that reaches the low edge of a tilted board drips off it`,reads:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,B,P],writes:[`surfaceWaterMm`,`suspendedPigmentGPerM2`,B],needs:[{role:S,sameStage:!1}]},gn={name:`soak`,summary:`soaking water carries staining pigment into the fibres`,reads:[`surfaceWaterMm`,`absorbedMm`,`suspendedPigmentGPerM2`,`paperPigmentGPerM2`,E],writes:[`suspendedPigmentGPerM2`,`paperPigmentGPerM2`],needs:[{solver:`absorption`,sameStage:!0}]},_n={name:`airLayer`,summary:`vapour leaves through a layer of air, fastest at a wash's edge`,reads:[`surfaceWaterMm`,`paperWaterMm`,`airHumidityRise`,C],writes:[`surfaceWaterMm`,`paperWaterMm`,`airHumidityRise`,C,H],dries:!0,role:`evaporation`};function vn(e){let t=Math.max(1,Math.round(1/e.cellMm));return{nx:Math.ceil(e.nx/t),ny:Math.ceil(e.ny/t),cellMm:e.cellMm*t,side:t}}function yn(e){let t=e.airTemperatureC;return 610.78*Math.exp(17.27*t/(t+237.3))*18.015/(8.314*(t+273.15))*1e-9}var bn=.25;function xn(e){let t=me({...e,relativeHumidity:0}),n=e.densityKgPerM3*1e-6;return e.vapourDiffusivityMm2PerS*yn(e)/(n*t)}function Sn(e,t){let n=e.vapourDiffusivityMm2PerS,r=bn,i=xn(e),a=i*Math.sqrt(.75);return{diffusionPerS:n/(t*t),feedPerS:n/(r*i*i),leakPerS:n/(.75*i*i),edgeFactor:Math.exp(-t/a),wetRateMmPerS:me(e)/r}}var Cn={name:`absorption`,summary:`standing water soaks into the paper below it`,reads:[`surfaceWaterMm`,`paperWaterMm`,C],writes:[`surfaceWaterMm`,`paperWaterMm`,`absorbedMm`]};function wn(e,t){return e*e/(4*t.capillaryDiffusivitySatMm2PerS)}var Tn={name:`capillary`,summary:`water spreads through the wet paper's fibres`,reads:[`paperWaterMm`],writes:[`paperWaterMm`],stableDtS:({cellMm:e,params:t})=>wn(e,t),maxSubsteps:16,dries:!0,pingPong:!0},En={name:`evaporation`,summary:`the room dries the water at one rate everywhere`,reads:[`surfaceWaterMm`,`paperWaterMm`,C],writes:[`surfaceWaterMm`,`paperWaterMm`,C,H],dries:!0,role:`evaporation`},Dn={surfaceFlow:Ae,absorption:Cn,capillary:Tn,evaporation:En},On={fields:[{name:`surfaceWaterMm`,unit:`mm`,valuesPerCell:1},ve,{name:`paperWaterMm`,unit:`mm`,valuesPerCell:1},{name:`surfaceFluxMm2PerS`,unit:`mm²/s`,valuesPerCell:2},{name:`absorbedMm`,unit:`mm`,valuesPerCell:1},V,U,F,_e],resources:[...s,T],stages:[{name:`surface`,solvers:[`surfaceFlow`]},{name:`absorption`,solvers:[`absorption`]},{name:`capillary`,solvers:[`capillary`]},{name:`evaporation`,solvers:[`evaporation`]}]},kn={...Dn,transport:G,edgeDrip:hn,settleLift:R,soak:gn,airLayer:_n,brushExchange:$e,brushSwirl:fn},[An,jn,Mn,Nn]=On.stages,Pn=e=>({name:e,unit:`g/m²`,valuesPerCell:A}),Fn={fields:[...On.fields,Pn(`suspendedPigmentGPerM2`),Pn(`depositedPigmentGPerM2`),Pn(`pitPigmentGPerM2`),Pn(`paperPigmentGPerM2`),D,L,{name:`airHumidityRise`,unit:`0–1`,valuesPerCell:1},...ht(A)],resources:[...On.resources,{name:je,unit:`mm³, µg`,values:Me(A)}],stages:[{name:`brush`,solvers:[`brushExchange`,`brushSwirl`]},{name:An.name,solvers:[...An.solvers,`transport`]},{name:`edge`,solvers:[`edgeDrip`]},{name:`pigment exchange`,solvers:[`settleLift`]},{name:jn.name,solvers:[...jn.solvers,`soak`]},Mn,{name:Nn.name,solvers:[`airLayer`]}]},In={...Fn,stages:Fn.stages.filter(e=>e.name!==jn.name&&e.name!==Mn.name)},Ln=`// Standing water soaks into the paper below it (Lucas-Washburn: w² grows by
// S² dt). The model and what it leaves out: absorption.twin.ts.

struct Params {
  cellCount: u32,
  dtS: f32,                  // the whole step: the update is exact
  sorptivityMmPerSqrtS: f32,
  paperCapacityMm: f32,      // pore volume per area
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> paperWaterMm: array<f32>;
@group(0) @binding(3) var<storage, read_write> absorbedMm: array<f32>; // this step's, for the pigment
@group(0) @binding(4) var<storage, read> wettedShare: array<f32>; // of the cell, what the water has crossed

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x;
  if (c >= p.cellCount) { return; }
  absorbedMm[c] = 0.0;
  let surfaceMm = surfaceWaterMm[c];
  if (surfaceMm <= 0.0) { return; }
  let paperMm = paperWaterMm[c];
  // Under the part the water has crossed only (0 counts as all of it).
  let share = select(1.0, wettedShare[c], wettedShare[c] > 0.0);
  let underMm = paperMm / share;
  let washburnMm = sqrt(underMm * underMm + p.sorptivityMmPerSqrtS * p.sorptivityMmPerSqrtS * p.dtS) - underMm;
  let movedMm = min(share * min(washburnMm, p.paperCapacityMm - underMm), surfaceMm);
  if (movedMm <= 0.0) { return; }
  surfaceWaterMm[c] = surfaceMm - movedMm;
  paperWaterMm[c] = paperMm + movedMm;
  absorbedMm[c] = movedMm;
}
`,Rn=async(e,t,n,r)=>{let[i]=await Vt(e,Ln,`absorption`),a=new ArrayBuffer(16),o=new Uint32Array(a),s=new Float32Array(a);o[0]=n.nx*n.ny;let c=e=>{s[2]=e.sorptivityMmPerSqrtS,s[3]=le(e)};c(r);let l=Bt(e,`absorption params`,a.byteLength),u=e.createBindGroup({label:`absorption`,layout:i.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:l}},{binding:1,resource:{buffer:t(`surfaceWaterMm`)}},{binding:2,resource:{buffer:t(`paperWaterMm`)}},{binding:3,resource:{buffer:t(`absorbedMm`)}},{binding:4,resource:{buffer:t(C)}}]});return{info:Cn,prepare(t){s[1]=t,e.queue.writeBuffer(l,0,a)},setParams:c,recordSubstep(e){e.setPipeline(i),e.setBindGroup(0,u),Ut(e,n)},destroy(){l.destroy()}}},zn=`// Capillary flow through the paper: ∂w/∂t = ∇·(D(s) ∇w), D = D_sat s^k.
// The model and what it leaves out: capillary.twin.ts. Reads one
// paper-water buffer and writes the other (ping-pong), since every cell reads
// its neighbours.

struct Params {
  nx: u32,
  ny: u32,
  cellMm: f32,
  dtS: f32,                      // one substep
  diffusivitySatMm2PerS: f32,    // D at saturation
  diffusivityExponent: f32,      // k
  paperCapacityMm: f32,
  _pad: f32,
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read> paperWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> paperWaterNextMm: array<f32>;

fn diffusivity(c: u32) -> f32 {
  if (p.diffusivityExponent == 0.0) { return p.diffusivitySatMm2PerS; }
  let saturation = min(paperWaterMm[c] / p.paperCapacityMm, 1.0);
  if (saturation <= 0.0) { return 0.0; }
  return p.diffusivitySatMm2PerS * pow(saturation, p.diffusivityExponent);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  let own = paperWaterMm[c];
  let dOwn = diffusivity(c);
  var change = 0.0;
  // Each face carries the mean of its two cells' D; the sheet's edge is closed.
  if (id.x > 0u) { change += 0.5 * (dOwn + diffusivity(c - 1u)) * (paperWaterMm[c - 1u] - own); }
  if (id.x + 1u < p.nx) { change += 0.5 * (dOwn + diffusivity(c + 1u)) * (paperWaterMm[c + 1u] - own); }
  if (id.y > 0u) { change += 0.5 * (dOwn + diffusivity(c - p.nx)) * (paperWaterMm[c - p.nx] - own); }
  if (id.y + 1u < p.ny) { change += 0.5 * (dOwn + diffusivity(c + p.nx)) * (paperWaterMm[c + p.nx] - own); }
  paperWaterNextMm[c] = own + p.dtS / (p.cellMm * p.cellMm) * change;
}
`,Bn=async(e,t,n,r)=>{let i=t(`paperWaterMm`),[a]=await Vt(e,zn,`capillary`),o=zt(e,`paperWaterMm ping-pong`,n),s=new ArrayBuffer(32),c=new Uint32Array(s),l=new Float32Array(s);c[0]=n.nx,c[1]=n.ny,l[2]=n.cellMm;let u=e=>{l[4]=e.capillaryDiffusivitySatMm2PerS,l[5]=e.capillaryDiffusivityExponent,l[6]=pe(le(e))};u(r);let d=Bt(e,`capillary params`,s.byteLength),f=(t,n)=>e.createBindGroup({label:`capillary`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:d}},{binding:1,resource:{buffer:t}},{binding:2,resource:{buffer:n}}]}),p=f(i,o),m=f(o,i);return{info:Tn,prepare(t){l[3]=t,e.queue.writeBuffer(d,0,s)},setParams:u,recordSubstep(e,t){e.setPipeline(a),e.setBindGroup(0,t%2==0?p:m),Ht(e,n)},destroy(){o.destroy(),d.destroy()}}},Vn=`// Water leaves the sheet into the room at a constant rate per area, surface
// water first. The model and what it leaves out: evaporation.twin.ts.

struct Params {
  cellCount: u32,
  dtS: f32,              // the whole step
  rateMmPerS: f32,       // evaporation rate per area, as a depth
  dryDepthMm: f32,       // at or under it the surface is dry
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> paperWaterMm: array<f32>;
@group(0) @binding(3) var<storage, read_write> wettedShare: array<f32>; // of the cell, what the water has crossed
@group(0) @binding(4) var<storage, read_write> surfaceCoverage: array<f32>; // what the paint covers of it, to empty

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x;
  if (c >= p.cellCount) { return; }
  let share = select(1.0, wettedShare[c], wettedShare[c] > 0.0);
  let lossMm = (p.rateMmPerS * p.dtS) * share;
  let surfaceMm = surfaceWaterMm[c];
  let paperMm = paperWaterMm[c];
  let fromSurface = min(surfaceMm, lossMm);
  let fromPaper = min(paperMm, lossMm - fromSurface);
  if (fromSurface > 0.0) { surfaceWaterMm[c] = surfaceMm - fromSurface; }
  if (surfaceMm - fromSurface <= p.dryDepthMm) {
    wettedShare[c] = 0.0;
    surfaceCoverage[c] = 0.0;
  }
  if (fromPaper > 0.0) { paperWaterMm[c] = paperMm - fromPaper; }
}
`,Hn=async(e,t,n,r)=>{let[i]=await Vt(e,Vn,`evaporation`),a=new ArrayBuffer(16),o=new Uint32Array(a),s=new Float32Array(a);o[0]=n.nx*n.ny;let c=e=>{s[2]=me(e),s[3]=e.dryDepthMm};c(r);let l=Bt(e,`evaporation params`,a.byteLength),u=e.createBindGroup({label:`evaporation`,layout:i.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:l}},{binding:1,resource:{buffer:t(`surfaceWaterMm`)}},{binding:2,resource:{buffer:t(`paperWaterMm`)}},{binding:3,resource:{buffer:t(C)}},{binding:4,resource:{buffer:t(H)}}]});return{info:En,prepare(t){s[1]=t,e.queue.writeBuffer(l,0,a)},setParams:c,recordSubstep(e){e.setPipeline(i),e.setBindGroup(0,u),Ut(e,n)},destroy(){l.destroy()}}},Un=Math.fround;function Wn(e,t,n){let r=[],i=0;for(;;){if(r.push({nx:e,ny:t,offset:i,cellMm:n}),i+=e*t,Math.max(e,t)<=3)return r;e=Math.ceil(e/2),t=Math.ceil(t/2),n*=2}}function Gn(e){let t=e.at(-1);return t.offset+t.nx*t.ny}function Kn(e){let t=Gn(e),n=e.findIndex((e,n)=>n>0&&t-e.offset<=660);return n<0?e.length-1:n}function qn(e,t,n,r){let i=e.cellMm*e.cellMm;return{gravityMmPerS2:Un(n),dtPerAreaSPerMm2:Un(t/i),capillaryPerAreaPerS2:Un(r/i)}}var Jn=`// The equations of the multigrid's levels, ahead of multigrid.wgsl and of
// bottom.wgsl: the stencil, the residual, a cell's exact solve, and the
// coefficients' restriction. Each of the two declares \`p\`, the level at hand.

struct LevelParams {
  nx: u32,
  ny: u32,
  offset: u32,
  coarseNx: u32,
  coarseNy: u32,
  coarseOffset: u32,
  cellMm: f32,
  dtS: f32,
  gravityMmPerS2: f32,
  capillaryMm3PerS2: f32,
  dtPerArea: f32,  // dt / dx², s/mm²
  capPerArea: f32, // γ' = (γ/ρ) / dx², 1/s²
};

@group(0) @binding(3) var<storage, read_write> rhs: array<vec2f>;
@group(0) @binding(4) var<storage, read_write> coef: array<vec4f>; // (a, M east, M south, w)

const bareMark = -1.0; // a in a coarse level's cell whose tile is not active
override bareStore: f32 = 0.0; // what it stands for: a bare cell's a

fn onLevel(i: i32, j: i32) -> bool {
  return i >= 0 && j >= 0 && i < i32(p.nx) && j < i32(p.ny);
}

fn cellAt(i: i32, j: i32) -> u32 {
  return p.offset + u32(j) * p.nx + u32(i);
}

// A cell's faces as coef has them, constant through a dispatch: M on the
// east, west, south and north faces and w of the cell across each, which of
// them are on the level (bits 1, 2, 4, 8), Σ M and their count n.
// On a coarse level w is a share (the wet part of the cells under it), and a
// cell counts a neighbour's surface by no more than its own share: with the
// neighbour's whole share a half-wet cell at a pool's edge has a head that
// falls as its level rises (g + γ' (n w − Σ w_nb) < 0, γ' many times g), and
// the correction it sends up is wrong in the mean over the pool.
struct Stencil {
  m: vec4f,
  w: vec4f,
  faces: u32,
  sumM: f32,
  n: f32,
};

fn stencilAt(i: i32, j: i32, own: vec4f) -> Stencil {
  let c = cellAt(i, j);
  var st = Stencil(vec4f(0.0), vec4f(0.0), 0u, 0.0, 0.0);
  if (i + 1 < i32(p.nx)) {
    st.m.x = own.y;
    st.w.x = coef[c + 1u].w;
    st.faces |= 1u;
    st.sumM += st.m.x;
    st.n += 1.0;
  }
  if (i > 0) {
    let west = coef[c - 1u];
    st.m.y = west.y;
    st.w.y = west.w;
    st.faces |= 2u;
    st.sumM += st.m.y;
    st.n += 1.0;
  }
  if (j + 1 < i32(p.ny)) {
    st.m.z = own.z;
    st.w.z = coef[c + p.nx].w;
    st.faces |= 4u;
    st.sumM += st.m.z;
    st.n += 1.0;
  }
  if (j > 0) {
    let north = coef[c - p.nx];
    st.m.w = north.z;
    st.w.w = north.w;
    st.faces |= 8u;
    st.sumM += st.m.w;
    st.n += 1.0;
  }
  if (p.offset != 0u) { st.w = min(st.w, vec4f(own.w)); }
  return st;
}

// The stencil's sums at the iterate x and its four neighbours' (east, west,
// south, north), in differences so that f32 keeps the small ones:
// Σ M (P − P_nb) and Σ (w η − w_nb η_nb).
struct Sums {
  m: f32,
  flow: f32,
  tension: f32,
  n: f32,
};

fn faceTerms(s: Sums, m: f32, wNb: f32, w: f32, x: vec2f, nb: vec2f) -> Sums {
  let dp = x.y - nb.y;
  let mdp = m * dp;
  let we = w * x.x;
  let wnb = wNb * nb.x;
  let t = we - wnb;
  return Sums(s.m, s.flow + mdp, s.tension + t, s.n);
}

fn sumsOf(st: Stencil, w: f32, x: vec2f, e: vec2f, wv: vec2f, s: vec2f, n: vec2f) -> Sums {
  var out = Sums(st.sumM, 0.0, 0.0, st.n);
  if ((st.faces & 1u) != 0u) {
    out = faceTerms(out, st.m.x, st.w.x, w, x, e);
  }
  if ((st.faces & 2u) != 0u) {
    out = faceTerms(out, st.m.y, st.w.y, w, x, wv);
  }
  if ((st.faces & 4u) != 0u) {
    out = faceTerms(out, st.m.z, st.w.z, w, x, s);
  }
  if ((st.faces & 8u) != 0u) {
    out = faceTerms(out, st.m.w, st.w.w, w, x, n);
  }
  return out;
}

// Dry, and every face closed: not an unknown, never touched.
fn sealed(own: vec4f, st: Stencil) -> bool {
  return own.w == 0.0 && st.sumM == 0.0;
}

// rhs minus the operator at the iterate x:
// (1) a η + (dt/dx²) Σ M (P − P_nb), (2) P − g η − γ' Σ (w η − w_nb η_nb).
fn residualOf(own: vec4f, r: vec2f, x: vec2f, s: Sums) -> vec2f {
  let div = p.dtPerArea * s.flow;
  let store = own.x * x.x;
  let left1 = store + div;
  let ge = p.gravityMmPerS2 * x.x;
  let pg = x.y - ge;
  let pulled = p.capPerArea * s.tension;
  let left2 = pg - pulled;
  return vec2f(r.x - left1, r.y - left2);
}

// The cell's 2 × 2 block solved exactly, its neighbours held, for the
// correction of its residual: δη = (r1 − β r2) / (a + β G), δP = r2 + G δη,
// with β = (dt/dx²) Σ M and G = g + γ' n w. The same Gauss-Seidel as solving
// for (η, P) outright; the correction form keeps f32's rounding to the
// differences (P alone is 300 to 4000 mm²/s², G η some 40 000).
fn relaxed(own: vec4f, r: vec2f, x: vec2f, s: Sums) -> vec2f {
  let res = residualOf(own, r, x, s);
  let beta = p.dtPerArea * s.m;
  let nw = s.n * own.w;
  let tension = p.capPerArea * nw;
  let g = p.gravityMmPerS2 + tension;
  let br2 = beta * res.y;
  let top = res.x - br2;
  let bg = beta * g;
  let bottom = own.x + bg;
  let dEta = top / bottom;
  let gd = g * dEta;
  let dP = res.y + gd;
  return x + vec2f(dEta, dP);
}

// The coarse level's coefficients: a and w the children's mean, each face's
// M the mean of the fine faces that cross it (0 at the level's edge).
fn restrictCoefTo(id: vec2u) {
  if (id.x >= p.coarseNx || id.y >= p.coarseNy) {
    return;
  }
  let ci = i32(id.x);
  let cj = i32(id.y);
  var aw = vec2f(0.0);
  var count = 0.0;
  for (var dj = 0; dj < 2; dj += 1) {
    for (var di = 0; di < 2; di += 1) {
      let i = 2 * ci + di;
      let j = 2 * cj + dj;
      if (onLevel(i, j)) {
        let own = coef[cellAt(i, j)];
        aw = aw + vec2f(select(own.x, bareStore, own.x < 0.0), own.w);
        count += 1.0;
      }
    }
  }
  aw = aw / count;
  var east = 0.0;
  if (ci + 1 < i32(p.coarseNx)) {
    var sum = 0.0;
    var faces = 0.0;
    for (var dj = 0; dj < 2; dj += 1) {
      let j = 2 * cj + dj;
      if (j < i32(p.ny)) {
        sum += coef[cellAt(2 * ci + 1, j)].y;
        faces += 1.0;
      }
    }
    east = sum / faces;
  }
  var south = 0.0;
  if (cj + 1 < i32(p.coarseNy)) {
    var sum = 0.0;
    var faces = 0.0;
    for (var di = 0; di < 2; di += 1) {
      let i = 2 * ci + di;
      if (i < i32(p.nx)) {
        sum += coef[cellAt(i, 2 * cj + 1)].z;
        faces += 1.0;
      }
    }
    south = sum / faces;
  }
  coef[p.coarseOffset + id.y * p.coarseNx + id.x] = vec4f(aw.x, east, south, aw.y);
}
`,Yn=`// The linear multigrid on a pyramid of levels (after equations.wgsl, the
// pieces of its arithmetic): the system of system.ts, a V-cycle of red-black
// block Gauss-Seidel in tiles (docs/research/t14-plan.md, section 2 and "Step
// 0 rethink"). Twin: multigrid.twin.ts, the same
// arithmetic in the same order.
//
// The smoother: a workgroup takes a 16 × 16 tile and one frozen cell around
// it into workgroup memory and runs \`tileSweeps\` red-black sweeps there, the
// frozen cells held at their value before the dispatch. Two dispatches each
// side of the coarse correction, the second of each pair on tiles shifted by
// half a tile (\`shift\`), so no tile edge stays where it was.
//
// Buffers: xIn and xOut are xA and xB, or xB and xA (two bind groups a
// level). A cycle starts and ends with level 0 in xA: \`smoothTile\` A to B,
// then shifted B to A; \`residualRestrict\` reads xA and writes the coarse
// level's rhs and a zero correction into xA; the smallest levels run their
// part of the cycle in one dispatch, on xA (bottom.wgsl); \`prolongSmooth\`
// (shifted) adds the coarse correction (xA) to the fine level's xA and writes
// xB; then \`smoothTile\` B to A. On levels ≥ 1, x is the
// correction and rhs the restricted residuals.
//
// On active tiles (stack/tiles.wgsl), for a system whose other tiles hold only
// sealed cells: the finer levels' passes have entry points that run a list of
// the level's tiles, or of the shifted ones with an unknown in them. A sealed
// cell outside them needs nothing done: no pass changes its x, and nothing
// reads its x to any effect but the correction, which is 0 there. What the
// next level reads of those tiles \`retire\` writes once, as a tile leaves the
// list: no residual, no correction, no face, and for a the mark bareMark, since
// the systems solved in turn each have their own (bareStore).

@group(0) @binding(0) var<uniform> p: LevelParams;
@group(0) @binding(1) var<storage, read_write> xIn: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> xOut: array<vec2f>;
// The active tiles and the blocks, the tiles shifted by half one
// (stack/tiles.wgsl); for the listed passes alone.
@group(1) @binding(0) var<storage, read> tiles: array<u32>;

override tileSweeps: u32 = 4u; // red-black sweeps inside a tile, a dispatch
override shift: u32 = 0u; // the tiles' origin, cells up and left: 0 or 8

fn xInAt(i: i32, j: i32) -> vec2f {
  if (!onLevel(i, j)) {
    return vec2f(0.0);
  }
  return xIn[cellAt(i, j)];
}

// The tile and its frozen cells in workgroup memory, 18 × 18.
const block = 16;
const side = 18;
var<workgroup> tile: array<vec2f, 324>;

// A thread's cell in a tile: where it is, and what stays constant.
struct Own {
  i: i32,
  j: i32,
  k: i32, // in \`tile\`
  live: bool, // on the level and not sealed
  coef: vec4f,
  st: Stencil,
  r: vec2f,
};

fn ownCell(first: vec2i, lid: vec3u) -> Own {
  let i = first.x + i32(lid.x);
  let j = first.y + i32(lid.y);
  var o = Own(i, j, (i32(lid.y) + 1) * side + i32(lid.x) + 1, false, vec4f(0.0), Stencil(vec4f(0.0), vec4f(0.0), 0u, 0.0, 0.0), vec2f(0.0));
  if (onLevel(i, j)) {
    let c = cellAt(i, j);
    o.coef = coef[c];
    o.st = stencilAt(i, j, o.coef);
    o.r = rhs[c];
    o.live = !sealed(o.coef, o.st);
  }
  return o;
}

// tileSweeps red-black sweeps of the tile's cells (red: i + j even, first);
// the frozen cells around it are never written.
fn sweepTile(o: Own) {
  for (var half = 0u; half < 2u * tileSweeps; half += 1u) {
    if (o.live && u32((o.i + o.j) & 1) == half % 2u) {
      let x = tile[o.k];
      let s = sumsOf(o.st, o.coef.w, x, tile[o.k + 1], tile[o.k - 1], tile[o.k + side], tile[o.k - side]);
      tile[o.k] = relaxed(o.coef, o.r, x, s);
    }
    workgroupBarrier();
  }
}

fn writeOwn(o: Own) {
  if (onLevel(o.i, o.j)) {
    xOut[cellAt(o.i, o.j)] = tile[o.k];
  }
}

// The tile at (x, y) of the level's, shifted: its first cell.
fn firstCell(at: vec2u) -> vec2i {
  return vec2i(at) * block - i32(shift);
}

fn tilesAcross() -> u32 { return (p.nx + 15u) / 16u; }
fn tileCount() -> u32 { return tilesAcross() * ((p.ny + 15u) / 16u); }

// Tile k of the list of them, or of the shifted ones.
fn listedFirst(k: u32) -> vec2i {
  if (shift == 0u) {
    let t = tiles[4u + k];
    return firstCell(vec2u(t % tilesAcross(), t / tilesAcross()));
  }
  let b = tiles[4u + 4u * tileCount() + k];
  return firstCell(vec2u(b % (tilesAcross() + 1u), b / (tilesAcross() + 1u)));
}

fn listedCount() -> u32 { return tiles[select(2u, 0u, shift == 0u)]; }

@compute @workgroup_size(16, 16)
fn smoothTile(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) l: u32) {
  smoothFrom(firstCell(wg.xy), lid, l);
}

// Workgroup wg of g takes tiles wg, wg + g, ... of the list, one after another.
@compute @workgroup_size(16, 16)
fn smoothListed(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) l: u32) {
  for (var k = wg.x; k < listedCount(); k += g.x) {
    smoothFrom(listedFirst(k), lid, l);
    workgroupBarrier(); // the next loads over this one's tile
  }
}

fn smoothFrom(first: vec2i, lid: vec3u, l: u32) {
  let ox = first.x - 1;
  let oy = first.y - 1;
  for (var k = i32(l); k < side * side; k += 256) {
    tile[k] = xInAt(ox + k % side, oy + k / side);
  }
  let o = ownCell(first, lid);
  workgroupBarrier();
  sweepTile(o);
  writeOwn(o);
}

// The coarse correction at a fine cell: bilinear on cell centres, 9/16 its
// coarse cell, 3/16 each toward the side it sits on, 1/16 diagonally; past
// the level's edge the coarse cell's own.
fn correctionAt(i: i32, j: i32) -> vec2f {
  let ci = i / 2;
  let cj = j / 2;
  var si = select(ci - 1, ci + 1, (i & 1) == 1);
  var sj = select(cj - 1, cj + 1, (j & 1) == 1);
  if (si < 0 || si >= i32(p.coarseNx)) {
    si = ci;
  }
  if (sj < 0 || sj >= i32(p.coarseNy)) {
    sj = cj;
  }
  let row = i32(p.coarseNx);
  let base = i32(p.coarseOffset);
  let c00 = xIn[u32(base + cj * row + ci)];
  let c10 = xIn[u32(base + cj * row + si)];
  let c01 = xIn[u32(base + sj * row + ci)];
  let c11 = xIn[u32(base + sj * row + si)];
  let w00 = 0.5625 * c00;
  let w10 = 0.1875 * c10;
  let w01 = 0.1875 * c01;
  let w11 = 0.0625 * c11;
  return ((w00 + w10) + w01) + w11;
}

// Σ M around a cell, from storage (the sealed test of a frozen cell).
fn mobilityAround(i: i32, j: i32, own: vec4f) -> f32 {
  let c = cellAt(i, j);
  var mE = 0.0;
  var mW = 0.0;
  var mS = 0.0;
  var mN = 0.0;
  if (i + 1 < i32(p.nx)) {
    mE = own.y;
  }
  if (i > 0) {
    mW = coef[c - 1u].y;
  }
  if (j + 1 < i32(p.ny)) {
    mS = own.z;
  }
  if (j > 0) {
    mN = coef[c - p.nx].z;
  }
  return ((mE + mW) + mS) + mN;
}

// The iterate plus the coarse correction, everywhere in the tile and its
// frozen cells (a sealed cell takes none), then the sweeps.
@compute @workgroup_size(16, 16)
fn prolongSmooth(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) l: u32) {
  prolongFrom(firstCell(wg.xy), lid, l);
}

@compute @workgroup_size(16, 16)
fn prolongListed(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) l: u32) {
  for (var k = wg.x; k < listedCount(); k += g.x) {
    prolongFrom(listedFirst(k), lid, l);
    workgroupBarrier();
  }
}

fn prolongFrom(first: vec2i, lid: vec3u, l: u32) {
  let ox = first.x - 1;
  let oy = first.y - 1;
  for (var k = i32(l); k < side * side; k += 256) {
    let i = ox + k % side;
    let j = oy + k / side;
    var v = vec2f(0.0);
    if (onLevel(i, j)) {
      let c = cellAt(i, j);
      let own = coef[c];
      v = xIn[c];
      if (!(own.w == 0.0 && mobilityAround(i, j, own) == 0.0)) {
        v = v + correctionAt(i, j);
      }
    }
    tile[k] = v;
  }
  let o = ownCell(first, lid);
  workgroupBarrier();
  sweepTile(o);
  writeOwn(o);
}

// The residual of a fine cell at the iterate in xIn (0 at a sealed cell).
fn residualAt(i: i32, j: i32) -> vec2f {
  let c = cellAt(i, j);
  let own = coef[c];
  let st = stencilAt(i, j, own);
  if (sealed(own, st)) {
    return vec2f(0.0);
  }
  let x = xIn[c];
  let s = sumsOf(st, own.w, x, xInAt(i + 1, j), xInAt(i - 1, j), xInAt(i, j + 1), xInAt(i, j - 1));
  return residualOf(own, rhs[c], x, s);
}

// One thread a coarse cell: the mean of its children's residuals becomes the
// coarse rhs, and the coarse correction starts at 0.
@compute @workgroup_size(8, 8)
fn residualRestrict(@builtin(global_invocation_id) id: vec3u) {
  restrictResidualTo(id.xy);
}

// A tile is 8 × 8 coarse cells: cell \`lid\` of the one at \`slot\` of the
// buffer's lists.
fn coarseCell(slot: u32, lid: vec3u) -> vec2u {
  let t = tiles[slot];
  return vec2u(t % tilesAcross(), t / tilesAcross()) * 8u + lid.xy;
}

@compute @workgroup_size(8, 8)
fn residualListed(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { restrictResidualTo(coarseCell(4u + k, lid)); }
}

fn restrictResidualTo(id: vec2u) {
  if (id.x >= p.coarseNx || id.y >= p.coarseNy) {
    return;
  }
  var sum = vec2f(0.0);
  var count = 0.0;
  for (var dj = 0; dj < 2; dj += 1) {
    for (var di = 0; di < 2; di += 1) {
      let i = 2 * i32(id.x) + di;
      let j = 2 * i32(id.y) + dj;
      if (onLevel(i, j)) {
        sum = sum + residualAt(i, j);
        count += 1.0;
      }
    }
  }
  let coarse = p.coarseOffset + id.y * p.coarseNx + id.x;
  rhs[coarse] = sum / count;
  xIn[coarse] = vec2f(0.0);
}

// The coarse level's coefficients (equations.wgsl).
@compute @workgroup_size(8, 8)
fn restrictCoef(@builtin(global_invocation_id) id: vec3u) {
  restrictCoefTo(id.xy);
}

@compute @workgroup_size(8, 8)
fn coefListed(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { restrictCoefTo(coarseCell(4u + k, lid)); }
}

// The tiles that left the list (the top of this file). Level 0's coef the
// caller writes, on the tiles: here it closes. A coarser level's the finer one's
// retire has marked.
@compute @workgroup_size(8, 8)
fn retire(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  for (var k = wg.x; k < tiles[1]; k += g.x) {
    let id = coarseCell(4u + tileCount() + k, lid);
    if (id.x >= p.coarseNx || id.y >= p.coarseNy) { continue; }
    let coarse = p.coarseOffset + id.y * p.coarseNx + id.x;
    coef[coarse] = vec4f(bareMark, 0.0, 0.0, 0.0);
    rhs[coarse] = vec2f(0.0);
    xIn[coarse] = vec2f(0.0);
    for (var child = 0; child < 4; child += 1) {
      let i = 2 * i32(id.x) + (child & 1);
      let j = 2 * i32(id.y) + (child >> 1u);
      if (p.offset == 0u && onLevel(i, j)) { coef[cellAt(i, j)] = vec4f(0.0); }
    }
  }
}
`,Xn=`// The smallest levels' part of a V-cycle in one dispatch (after equations.wgsl):
// from level \`top\` down to the coarsest and back. Each of their passes has a
// few hundred cells at most, and a dispatch costs the same however little is in
// it, so as dispatches of their own they were half the solve's time with little
// water on the sheet (T38). One workgroup runs them one after another, the
// iterates and the right-hand sides of all these levels in its memory. The
// passes are multigrid.wgsl's, and so is their arithmetic.

struct Slot {
  @size(256) level: LevelParams, // the uniform's offset alignment
};

@group(0) @binding(0) var<uniform> levels: array<Slot, 16>;
@group(0) @binding(1) var<storage, read_write> x: array<vec2f>; // xA

override top: u32;
override last: u32;
override tileSweeps: u32 = 4u;
override coarsestSweeps: u32 = 4u;

const threads = 256u;
const mostCells = 660u; // bottomCells in pyramid.ts: 24 B a cell of the 16 KB
const rounds = 3u; // a thread's cells of a level, at most
const block = 16;

var<private> p: LevelParams;
var<private> first: u32; // the top level's first cell in the pyramid

var<workgroup> xA: array<vec2f, mostCells>;
var<workgroup> xB: array<vec2f, mostCells>;
var<workgroup> r: array<vec2f, mostCells>;

fn takeLevel(l: u32) { p = levels[l].level; }

fn xAt(inB: bool, i: i32, j: i32) -> vec2f {
  if (!onLevel(i, j)) { return vec2f(0.0); }
  let c = cellAt(i, j) - first;
  if (inB) { return xB[c]; }
  return xA[c];
}

fn setX(inB: bool, i: i32, j: i32, value: vec2f) {
  let c = cellAt(i, j) - first;
  if (inB) { xB[c] = value; } else { xA[c] = value; }
}

struct Own {
  i: i32,
  j: i32,
  live: bool, // on the level and not sealed
  coef: vec4f,
  st: Stencil,
  r: vec2f,
};

// multigrid.wgsl's smoothTile over the whole level, from xA to xB or back: a
// neighbour in the cell's own tile as the sweeps leave it, one across a tile's
// edge as it was before them.
fn smoothLevel(t: u32, fromB: bool, shift: i32) {
  var mine: array<Own, rounds>;
  for (var n = 0u; n < rounds; n += 1u) {
    let k = t + n * threads;
    mine[n].live = false;
    if (k < p.nx * p.ny) {
      let i = i32(k % p.nx);
      let j = i32(k / p.nx);
      let own = coef[cellAt(i, j)];
      let st = stencilAt(i, j, own);
      mine[n] = Own(i, j, !sealed(own, st), own, st, r[cellAt(i, j) - first]);
      setX(!fromB, i, j, xAt(fromB, i, j));
    }
  }
  workgroupBarrier();
  for (var half = 0u; half < 2u * tileSweeps; half += 1u) {
    for (var n = 0u; n < rounds; n += 1u) {
      if (!mine[n].live) { continue; }
      let i = mine[n].i;
      let j = mine[n].j;
      if (u32((i + j) & 1) != half % 2u) { continue; }
      let u = (i + shift) % block;
      let v = (j + shift) % block;
      let now = xAt(!fromB, i, j);
      let s = sumsOf(mine[n].st, mine[n].coef.w, now,
        xAt(fromB == (u == block - 1), i + 1, j), xAt(fromB == (u == 0), i - 1, j),
        xAt(fromB == (v == block - 1), i, j + 1), xAt(fromB == (v == 0), i, j - 1));
      setX(!fromB, i, j, relaxed(mine[n].coef, mine[n].r, now, s));
    }
    workgroupBarrier();
  }
}

// residualRestrict: the coarse rhs, and a coarse correction of 0.
fn restrictResidual(t: u32) {
  for (var k = t; k < p.coarseNx * p.coarseNy; k += threads) {
    var sum = vec2f(0.0);
    var count = 0.0;
    for (var dj = 0; dj < 2; dj += 1) {
      for (var di = 0; di < 2; di += 1) {
        let i = 2 * i32(k % p.coarseNx) + di;
        let j = 2 * i32(k / p.coarseNx) + dj;
        if (onLevel(i, j)) {
          sum = sum + residualAt(i, j);
          count += 1.0;
        }
      }
    }
    let coarse = p.coarseOffset + k - first;
    r[coarse] = sum / count;
    xA[coarse] = vec2f(0.0);
  }
  workgroupBarrier();
}

fn residualAt(i: i32, j: i32) -> vec2f {
  let c = cellAt(i, j);
  let own = coef[c];
  let st = stencilAt(i, j, own);
  if (sealed(own, st)) { return vec2f(0.0); }
  let now = xA[c - first];
  let s = sumsOf(st, own.w, now, xAt(false, i + 1, j), xAt(false, i - 1, j), xAt(false, i, j + 1), xAt(false, i, j - 1));
  return residualOf(own, r[c - first], now, s);
}

// The coarsest level, in place.
fn solveCoarsest(t: u32) {
  for (var half = 0u; half < 2u * coarsestSweeps; half += 1u) {
    for (var k = t; k < p.nx * p.ny; k += threads) {
      let i = i32(k % p.nx);
      let j = i32(k / p.nx);
      if (u32((i + j) & 1) != half % 2u) { continue; }
      let c = cellAt(i, j);
      let own = coef[c];
      let st = stencilAt(i, j, own);
      if (sealed(own, st)) { continue; }
      let now = xA[c - first];
      let s = sumsOf(st, own.w, now, xAt(false, i + 1, j), xAt(false, i - 1, j), xAt(false, i, j + 1), xAt(false, i, j - 1));
      xA[c - first] = relaxed(own, r[c - first], now, s);
    }
    workgroupBarrier();
  }
}

// prolongSmooth's first half: the coarse correction, but to a sealed cell.
fn correct(t: u32) {
  for (var k = t; k < p.nx * p.ny; k += threads) {
    let i = i32(k % p.nx);
    let j = i32(k / p.nx);
    let c = cellAt(i, j);
    let own = coef[c];
    if (sealed(own, stencilAt(i, j, own))) { continue; }
    xA[c - first] = xA[c - first] + correctionAt(i, j);
  }
  workgroupBarrier();
}

// multigrid.wgsl's correctionAt.
fn correctionAt(i: i32, j: i32) -> vec2f {
  let ci = i / 2;
  let cj = j / 2;
  var si = select(ci - 1, ci + 1, (i & 1) == 1);
  var sj = select(cj - 1, cj + 1, (j & 1) == 1);
  if (si < 0 || si >= i32(p.coarseNx)) { si = ci; }
  if (sj < 0 || sj >= i32(p.coarseNy)) { sj = cj; }
  let row = i32(p.coarseNx);
  let base = i32(p.coarseOffset - first);
  let w00 = 0.5625 * xA[u32(base + cj * row + ci)];
  let w10 = 0.1875 * xA[u32(base + cj * row + si)];
  let w01 = 0.1875 * xA[u32(base + sj * row + ci)];
  let w11 = 0.0625 * xA[u32(base + sj * row + si)];
  return ((w00 + w10) + w01) + w11;
}

@compute @workgroup_size(256)
fn cycle(@builtin(local_invocation_index) t: u32) {
  takeLevel(top);
  first = p.offset;
  for (var k = t; k < p.nx * p.ny; k += threads) {
    xA[k] = x[first + k];
    r[k] = rhs[first + k];
  }
  workgroupBarrier();
  for (var l = top; l < last; l += 1u) {
    takeLevel(l);
    smoothLevel(t, false, 0);
    smoothLevel(t, true, block / 2);
    restrictResidual(t);
  }
  takeLevel(last);
  solveCoarsest(t);
  for (var l = last; l > top; l -= 1u) {
    takeLevel(l - 1u);
    correct(t);
    smoothLevel(t, false, block / 2);
    smoothLevel(t, true, 0);
  }
  for (var k = t; k < p.nx * p.ny; k += threads) { x[first + k] = xA[k]; }
}

// These levels' coefficients, each from the one above.
@compute @workgroup_size(256)
fn coefficients(@builtin(local_invocation_index) t: u32) {
  for (var l = top; l < last; l += 1u) {
    takeLevel(l);
    for (var k = t; k < p.coarseNx * p.coarseNy; k += threads) {
      restrictCoefTo(vec2u(k % p.coarseNx, k / p.coarseNx));
    }
    storageBarrier();
  }
}
`,Zn=256,Qn=48,$n=16,er=8;async function tr(e,t,n=4,r){let i=Wn(t.nx,t.ny,t.cellMm),a=Gn(i),o=(t,n)=>e.createBuffer({label:`multigrid ${t}`,size:a*n,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),s=o(`x A`,8),c=o(`x B`,8),l=o(`rhs`,8),u=o(`coef`,16),d=e.createBuffer({label:`multigrid levels`,size:Zn*$n,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),f=e=>({binding:e,visibility:GPUShaderStage.COMPUTE,buffer:{type:`storage`}}),p=e.createBindGroupLayout({label:`multigrid`,entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:`uniform`}},f(1),f(2),f(3),f(4)]}),m=e.createPipelineLayout({label:`multigrid`,bindGroupLayouts:[p]}),h=e.createBindGroupLayout({label:`multigrid tiles`,entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:`read-only-storage`}}]}),g=e.createPipelineLayout({label:`multigrid on tiles`,bindGroupLayouts:[p,h]}),_=(t,n)=>e.createShaderModule({label:t,code:`${Jn}\n${n}`}),v=_(`multigrid`,Yn),y=_(`multigrid bottom`,Xn),b=(t,n={},r=m,i=v)=>e.createComputePipelineAsync({label:`multigrid ${t}`,layout:r,compute:{module:i,entryPoint:t,constants:n}}),x=i.length-1,S=Kn(i),C=(e,t)=>b(e,{top:S,last:x,...t},m,y),w=r?[r.list,...r.list.coarser].slice(0,S):[],T={tileSweeps:n,shift:8},E=w.length>0?Rt(v,`multigrid`,[b(`smoothListed`,{tileSweeps:n,shift:0},g),b(`smoothListed`,T,g),b(`prolongListed`,T,g),b(`residualListed`,{},g),b(`retire`,{},g)]):null,D=Rt(v,`multigrid`,[b(`smoothTile`,{tileSweeps:n,shift:0}),b(`smoothTile`,T),b(`prolongSmooth`,T),b(`residualRestrict`)]),O=r?.bareStore??[0],ee=Promise.all(O.map(e=>Promise.all([b(`restrictCoef`,{bareStore:e}),b(`coefListed`,{bareStore:e},g),C(`coefficients`,{bareStore:e})])));ee.catch(()=>{});let[[te,k,ne,A],j,[M],re]=await Promise.all([D,E,Rt(y,`multigrid bottom`,[C(`cycle`,{tileSweeps:n,coarsestSweeps:4})]),ee]),ie=(t,n,r)=>e.createBindGroup({label:`multigrid level ${t}`,layout:p,entries:[{binding:0,resource:{buffer:d,offset:t*Zn,size:Qn}},{binding:1,resource:{buffer:n}},{binding:2,resource:{buffer:r}},{binding:3,resource:{buffer:l}},{binding:4,resource:{buffer:u}}]}),N=i.map((e,t)=>ie(t,s,c)),P=i.map((e,t)=>ie(t,c,s)),F=e.createBindGroup({label:`multigrid bottom`,layout:p,entries:[{binding:0,resource:{buffer:d}},{binding:1,resource:{buffer:s}},{binding:2,resource:{buffer:c}},{binding:3,resource:{buffer:l}},{binding:4,resource:{buffer:u}}]}),I=w.map(t=>e.createBindGroup({label:`multigrid tiles`,layout:h,entries:[{binding:0,resource:{buffer:t.buffer}}]})),L=e=>r?.list.whole?void 0:w[e],R=(e,t)=>[Math.ceil((e.nx+t)/16),Math.ceil((e.ny+t)/16)],z=e=>[Math.ceil(i[e+1].nx/er),Math.ceil(i[e+1].ny/er)];return{levels:i,x:s,rhs:l,coef:u,prepare(t,n,r){let a=new ArrayBuffer(Zn*i.length);i.forEach((e,o)=>{let s=new Uint32Array(a,o*Zn,Qn/4),c=new Float32Array(a,o*Zn,Qn/4),l=i[o+1],u=qn(e,t,n,r);s[0]=e.nx,s[1]=e.ny,s[2]=e.offset,s[3]=l?.nx??0,s[4]=l?.ny??0,s[5]=l?.offset??0,c[6]=e.cellMm,c[7]=t,c[8]=n,c[9]=r,c[10]=u.dtPerAreaSPerMm2,c[11]=u.capillaryPerAreaPerS2}),e.queue.writeBuffer(d,0,a)},recordRetire(e){w.forEach((t,n)=>{e.setPipeline(j[4]),e.setBindGroup(0,N[n]),e.setBindGroup(1,I[n]),e.dispatchWorkgroups(t.workgroups)})},recordCoefficients(e,t=0){let[n,r,i]=re[t];for(let t=0;t<S;t+=1){let i=L(t);e.setPipeline(i?r:n),e.setBindGroup(0,N[t]),i?(e.setBindGroup(1,I[t]),e.dispatchWorkgroups(i.workgroups)):e.dispatchWorkgroups(...z(t))}S!==x&&(e.setPipeline(i),e.setBindGroup(0,F),e.dispatchWorkgroups(1))},recordCycles(e,t){let n=(t,n,r,i,a,o=!1)=>{let s=L(t);e.setPipeline(s?a:r),e.setBindGroup(0,n[t]),s?(e.setBindGroup(1,I[t]),e.dispatchWorkgroups(o?s.blockWorkgroups:s.workgroups)):e.dispatchWorkgroups(...i)},[r,a,o,s]=j??[];for(let c=0;c<t;c+=1){for(let e=0;e<S;e+=1){let t=R(i[e],0),o=R(i[e],8);n(e,N,te,t,r),n(e,P,k,o,a,!0),n(e,N,A,z(e),s)}e.setPipeline(M),e.setBindGroup(0,F),e.dispatchWorkgroups(1);for(let e=S-1;e>=0;--e){let t=R(i[e],8);n(e,N,ne,t,o,!0),n(e,P,te,R(i[e],0),r)}}},recordSmooth(e,t){e.setPipeline(te);for(let n=0;n<t;n+=1)e.setBindGroup(0,(n%2==0?N:P)[0]),e.dispatchWorkgroups(...R(i[0],0))},destroy(){for(let e of[s,c,l,u,d])e.destroy()}}}var nr=`// Evaporation through a layer of air above the sheet. The model and what it
// leaves out: airLayer.twin.ts. \`setup\` writes level 0 of the multigrid's
// system for the humidity's implicit step; the V-cycles solve it
// (multigrid/); \`evaporate\` takes the water and stores the humidity. The
// humidity's cells are p.side x p.side of the sheet's (airGrid, airLayer.ts).

struct Params {
  nx: u32,
  ny: u32,
  dtS: f32,
  diffusionPerS: f32,  // D / cellMm²
  feedPerS: f32,       // D / (α δ²): from the wet paper
  leakPerS: f32,       // D / ((1 - α) δ²): to the room
  edgeFactor: f32,     // humidity one cell past the sheet's edge, per unit at the edge
  wetRateMmPerS: f32,  // Carrier's rate / α
  residualFilmMm: f32, // water at which a cell counts as fully wet
  diffusivityMm2PerS: f32, // D: the system's M
  side: u32,       // the sheet's cells across one of the air's
  dryDepthMm: f32, // at or under it the surface is dry
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read> oldRise: array<f32>;
@group(0) @binding(4) var<storage, read> surfaceMm: array<f32>;
@group(0) @binding(5) var<storage, read> paperMm: array<f32>;
@group(0) @binding(6) var<storage, read> solved: array<vec2f>; // the multigrid's x: (s, s)
@group(0) @binding(7) var<storage, read_write> airHumidityRise: array<f32>;
@group(0) @binding(8) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(9) var<storage, read_write> paperWaterMm: array<f32>;
@group(0) @binding(10) var<storage, read_write> mgX: array<vec2f>;
@group(0) @binding(11) var<storage, read_write> mgRhs: array<vec2f>;
@group(0) @binding(12) var<storage, read_write> mgCoef: array<vec4f>; // (a, M east, M south, w)

@group(0) @binding(13) var<storage, read> wettedIn: array<f32>; // of a cell, what the water has crossed
@group(0) @binding(14) var<storage, read_write> wettedShare: array<f32>; // the same, to empty
@group(0) @binding(15) var<storage, read_write> surfaceCoverage: array<f32>; // what the paint covers of it, to empty

// The air's cells across and down.
fn airCells() -> vec2u { return (vec2u(p.nx, p.ny) + p.side - 1u) / p.side; }

// Equation 1 of the multigrid with P = η = s: a = 1 + dt (feed ω + leak) plus
// the ghost past the sheet's edge, M = D, rEta = s_old + dt feed ω.
@compute @workgroup_size(8, 8)
fn setup(@builtin(global_invocation_id) id: vec3u) {
  let air = airCells();
  if (any(id.xy >= air)) { return; }
  let c = id.y * air.x + id.x;
  // The means over the sheet's cells under it.
  let first = id.xy * p.side;
  let end = min(first + p.side, vec2u(p.nx, p.ny));
  var omega = 0.0;
  var old = 0.0;
  for (var j = first.y; j < end.y; j += 1u) {
    for (var i = first.x; i < end.x; i += 1u) {
      let k = j * p.nx + i;
      omega += min(select(1.0, wettedIn[k], wettedIn[k] > 0.0), (surfaceMm[k] + paperMm[k]) / p.residualFilmMm);
      old += oldRise[k];
    }
  }
  let count = f32((end.x - first.x) * (end.y - first.y));
  omega /= count;
  old /= count;
  let fed = p.feedPerS * omega;
  var missing = 0.0;
  if (id.x == 0u) { missing += 1.0; }
  if (id.x + 1u >= air.x) { missing += 1.0; }
  if (id.y == 0u) { missing += 1.0; }
  if (id.y + 1u >= air.y) { missing += 1.0; }
  let offSheetTerm = (p.dtS * p.diffusionPerS) * (1.0 - p.edgeFactor);
  let a = (1.0 + p.dtS * (fed + p.leakPerS)) + offSheetTerm * missing;
  mgCoef[c] = vec4f(a, p.diffusivityMm2PerS, p.diffusivityMm2PerS, 0.0);
  mgRhs[c] = vec2f(old + p.dtS * fed, 0.0);
  mgX[c] = vec2f(old, old);
}

fn riseOf(cell: vec2i) -> f32 {
  let air = airCells();
  let at = vec2u(clamp(cell, vec2i(0), vec2i(air) - 1));
  return clamp(solved[at.y * air.x + at.x].x, 0.0, 1.0);
}

@compute @workgroup_size(8, 8)
fn evaporate(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  airHumidityRise[c] = riseOf(vec2i(id.xy / p.side));
  // Between the four air cells' centres round this one's.
  let at = (vec2f(id.xy) + 0.5) / f32(p.side) - 0.5;
  let base = vec2i(floor(at));
  let f = at - floor(at);
  let rise = mix(
    mix(riseOf(base), riseOf(base + vec2i(1, 0)), f.x),
    mix(riseOf(base + vec2i(0, 1)), riseOf(base + vec2i(1, 1)), f.x),
    f.y,
  );
  let surface = surfaceWaterMm[c];
  let paper = paperWaterMm[c];
  let share = select(1.0, wettedShare[c], wettedShare[c] > 0.0);
  let omega = min(share, (surface + paper) / p.residualFilmMm);
  let lossMm = p.wetRateMmPerS * omega * (1.0 - rise) * p.dtS;
  let fromSurface = min(surface, lossMm);
  let fromPaper = min(paper, lossMm - fromSurface);
  if (fromSurface > 0.0) { surfaceWaterMm[c] = surface - fromSurface; }
  if (surface - fromSurface <= p.dryDepthMm) {
    wettedShare[c] = 0.0;
    surfaceCoverage[c] = 0.0;
  }
  if (fromPaper > 0.0) { paperWaterMm[c] = paper - fromPaper; }
}
`,rr=async(e,t,n,r)=>{let i=vn(n),[[a,o],s]=await Promise.all([Vt(e,nr,`airLayer`,[`setup`,`evaporate`]),tr(e,i)]),c=t(`airHumidityRise`),l=t(`surfaceWaterMm`),u=t(`paperWaterMm`),d=t(C),f=new ArrayBuffer(48),p=new Uint32Array(f),m=new Float32Array(f);p[0]=n.nx,p[1]=n.ny,p[10]=i.side;let h=e=>{let t=Sn(e,i.cellMm);m[3]=t.diffusionPerS,m[4]=t.feedPerS,m[5]=t.leakPerS,m[6]=t.edgeFactor,m[7]=t.wetRateMmPerS,m[8]=e.residualFilmMm,m[9]=e.vapourDiffusivityMm2PerS,m[11]=e.dryDepthMm};h(r);let g=Bt(e,`airLayer params`,f.byteLength),_=e.createBindGroup({label:`airLayer setup`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:g}},{binding:1,resource:{buffer:c}},{binding:4,resource:{buffer:l}},{binding:5,resource:{buffer:u}},{binding:10,resource:{buffer:s.x}},{binding:11,resource:{buffer:s.rhs}},{binding:12,resource:{buffer:s.coef}},{binding:13,resource:{buffer:d}}]}),v=e.createBindGroup({label:`airLayer evaporate`,layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:g}},{binding:6,resource:{buffer:s.x}},{binding:7,resource:{buffer:c}},{binding:8,resource:{buffer:l}},{binding:9,resource:{buffer:u}},{binding:14,resource:{buffer:d}},{binding:15,resource:{buffer:t(H)}}]});return{info:_n,prepare(t){m[2]=t,s.prepare(t,1,0),e.queue.writeBuffer(g,0,f)},setParams:h,recordSubstep(e){e.setPipeline(a),e.setBindGroup(0,_),Ht(e,i),s.recordCoefficients(e),s.recordCycles(e,1),e.setPipeline(o),e.setBindGroup(0,v),Ht(e,n)},destroy(){s.destroy(),g.destroy()}}},ir=`// The surface water's step, implicit in its level (T14): the set-up of the multigrid's
// level 0 from the fields (for the vehicle's pull, then the head), and the fluxes, the outflow limit and the water's
// move from its solved head. The model is in the twin, surfaceFlow.twin.ts; these
// passes do its arithmetic in its order. The V-cycles between are
// water/multigrid's. One thread a cell, on the active tiles (stack/tiles.wgsl).
//
// Why the tiles that are not active change nothing: they and the tiles
// around them hold no wet cell, so no face there is open and nothing in them
// moves. What a wet cell's step reads lies a few cells from it, in the
// active tiles, all computed in this very step. What an active tile's outer
// cells read across the border is a bare cell's: \`retire\` writes it once, when
// a tile leaves the set, and it holds as long as the tile is bare.
//
// Fluxes per cell as (east face, south face), mm²/s, positive toward +x, +y.

struct Params {
  nx: u32,
  ny: u32,
  cellMm: f32,
  dtS: f32,
  gravityMmPerS2: f32,     // the part square to the sheet
  viscosityMm2PerS: f32,
  dryDepthMm: f32,
  residualFilmMm: f32,
  capillaryLengthMm: f32,
  contactAngleDryRad: f32,
  surfaceLayerCapacityMm: f32,
  capPerArea: f32,         // γ' = (γ/ρ) / dx², 1/s², as the multigrid's level 0
  tensionLossMost: f32,    // Π_s / ρ, the vehicle's (mm³/s²)
  tensionLossCap: f32,
  downhillRightMmPerS2: f32, // gravity along a tilted sheet
  dtPerCell: f32,          // dt / dx, s/mm
  mobilityMost: f32,       // the most a face's M this step over its wetted share, mm·s
  downhillNearMmPerS2: f32,
  transportSubsteps: f32,  // the most, maxTransportSubsteps (water/surfaceRole.ts)
  gumIntrinsicLPerG: f32,  // [η], gum arabic's Martin curve (surfaceFlow.ts)
  gumMostGPerL: f32,       // the most gum the curve reads
  leastWettedShare: f32,   // the least a wet cell's share counts as
  tiltDragRight: f32,      // the least drag on a tilted sheet times the share
  tiltDragNear: f32,       // (surfaceFlow.ts, tiltDragLeast); 0 on a flat one
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> fluxMm2PerS: array<vec2f>; // the last applied flux
@group(0) @binding(3) var<storage, read> paperWaterMm: array<f32>;
@group(0) @binding(4) var<storage, read> grainSortedMm: array<f32>;
@group(0) @binding(5) var<storage, read> vehicleGPerM2: array<f32>;
@group(0) @binding(6) var<storage, read> depositSetFraction: array<f32>;
// Where the bristles drag the water this step, and when (surfaceFlow.ts, brushDragField).
@group(0) @binding(7) var<storage, read> brushDrag: array<f32>;
// Scratch: (level, flowing depth, film surface, tension loss over ρ) a cell.
@group(0) @binding(8) var<storage, read_write> cell: array<vec4f>;
// Scratch: each cell's east and south K, then q⁺.
@group(0) @binding(9) var<storage, read_write> known: array<vec2f>;
// Scratch: each cell's outflow scales, A (gross) at 2c and B (net) at 2c + 1.
@group(0) @binding(10) var<storage, read_write> scale: array<f32>;
// scale[2c + 1], from setUpEdge until limitNet takes it: a wet cell's wetted
// share, a dry one's pinning depth.
// scale[2c], from setUpEdge until limitGross takes it: the cell's liquid's
// viscosity over the water's (surfaceFlow.ts, gumViscosityRatio).
// The multigrid's level 0 (its first nx × ny cells): the iterate (η, P), the
// right-hand side (rEta, rP), the coefficients (a, M east, M south, w). For
// the pull's solve first: (Π, g Π), (a Π⁰, 0), (1/λ, N/g east, N/g south, 0).
@group(0) @binding(11) var<storage, read_write> x: array<vec2f>;
@group(0) @binding(12) var<storage, read_write> rhs: array<vec2f>;
@group(0) @binding(13) var<storage, read_write> coef: array<vec4f>;
// What the step tells transport (water/surfaceRole.ts): its substeps, and
// the count the flow asked for as an f32's bits.
@group(0) @binding(14) var<storage, read_write> stats: array<atomic<u32>, 4>;
// How much of each cell the standing water has crossed (surfaceFlow.ts).
@group(0) @binding(15) var<storage, read_write> wettedShare: array<f32>;
// How much of the surface the vehicle covers, per area of the cell
// (pigment/transport, surfaceCoverageField).
@group(0) @binding(16) var<storage, read_write> surfaceCoverage: array<f32>;
// The active tiles: [0] how many, [1] how many left the set, the two lists
// from [4] and from [4 + the tiles of the sheet] (stack/tiles.wgsl).
@group(0) @binding(17) var<storage, read> tiles: array<u32>;
const tileSide = 16u; // stack/tiles.gpu.ts
const grainTileCells = 128u; // grainTileCells in grain/grain.ts

fn grainOffset(c: u32) -> u32 {
  let i = c % p.nx;
  let j = c / p.nx;
  return ((j % grainTileCells) * grainTileCells + (i % grainTileCells)) * 16u;
}

// levelMm and flowingDepthMm: grain/level.ts's, with the same arithmetic.
fn levelMm(waterMm: f32, o: u32) -> f32 {
  if (waterMm <= 0.0) { return grainSortedMm[o]; }
  let volume = 16.0 * waterMm;
  var sum = 0.0;
  for (var k = 1u; k < 16u; k += 1u) {
    sum += grainSortedMm[o + k - 1u];
    let level = (volume + sum) / f32(k);
    if (level <= grainSortedMm[o + k]) { return level; }
  }
  sum += grainSortedMm[o + 15u];
  return (volume + sum) / 16.0;
}

fn flowingDepthMm(level: f32, o: u32) -> f32 {
  let connecting = (grainSortedMm[o + 7u] + grainSortedMm[o + 8u]) * 0.5;
  if (level <= connecting) { return 0.0; }
  var wet = 8.0;
  var sum = 0.0;
  for (var k = 8u; k < 16u; k += 1u) {
    let height = grainSortedMm[o + k];
    if (height >= level) { break; }
    wet += 1.0;
    sum += height;
  }
  return max(0.0, (wet * level - 8.0 * connecting - sum) / 16.0);
}

fn pinningDepthMm(paperMm: f32) -> f32 {
  let topLayerFull = clamp(paperMm / p.surfaceLayerCapacityMm, 0.0, 1.0);
  let angleRad = p.contactAngleDryRad * (1.0 - topLayerFull);
  return 2.0 * p.capillaryLengthMm * sin(0.5 * angleRad);
}

// The bristles over a cell through the whole step (one substep from 0).
fn bristlesOver(c: u32) -> vec3f {
  let at = 5u * c;
  let fromS = brushDrag[at + 3u];
  let toS = brushDrag[at + 4u];
  if (!(toS > fromS)) { return vec3f(0.0); }
  let overlapS = min(p.dtS, toS) - max(0.0, fromS);
  if (!(overlapS > 0.0)) { return vec3f(0.0); }
  let w = overlapS / (p.dtS * (toS - fromS));
  return vec3f(brushDrag[at] * w, brushDrag[at + 1u] * w, brushDrag[at + 2u] * w);
}

fn cellOf(id: vec2u) -> i32 {
  if (id.x >= p.nx || id.y >= p.ny) { return -1; }
  return i32(id.y * p.nx + id.x);
}

// The most water in the paper of a dry cell beside this one, mm, or at its
// corners when none beside it is dry; negative when none of the eight is.
// (The sheet's edge is a wall.)
fn paperAheadMm(at: vec2u) -> f32 {
  var beside = -1.0;
  var corner = -1.0;
  let first = max(at, vec2u(1u)) - 1u;
  let last = min(at + 1u, vec2u(p.nx, p.ny) - 1u);
  for (var b = first.y; b <= last.y; b += 1u) {
    for (var a = first.x; a <= last.x; a += 1u) {
      let nb = b * p.nx + a;
      if (surfaceWaterMm[nb] > p.dryDepthMm) { continue; }
      if (a == at.x || b == at.y) {
        beside = max(beside, paperWaterMm[nb]);
      } else {
        corner = max(corner, paperWaterMm[nb]);
      }
    }
  }
  return select(beside, corner, beside < 0.0);
}

// Set-up 0: each cell's wetted share: none where it is dry, all where no
// edge runs through it, else what the brush and the flow left, or as much
// more as the water there stands too deep for its edge to hold. And its
// liquid's viscosity over the water's.
fn setUpEdgeAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let before = wettedShare[c];
  let h = surfaceWaterMm[c];
  let kc = p.gumIntrinsicLPerG * min(max(dissolvedGPerL(c), 0.0), p.gumMostGPerL);
  scale[2u * c] = 1.0 + kc * exp(0.5 * kc);
  if (!(h > p.dryDepthMm)) {
    wettedShare[c] = 0.0;
    scale[2u * c + 1u] = pinningDepthMm(paperWaterMm[c]);
    return;
  }
  var now = 1.0;
  if (before > 0.0 && before < 1.0) {
    let ahead = paperAheadMm(id);
    if (ahead >= 0.0) { now = grownShare(c, h, max(before, p.leastWettedShare), ahead); }
  }
  wettedShare[c] = now;
  scale[2u * c + 1u] = now;
}

fn grownShare(c: u32, h: f32, share: f32, aheadMm: f32) -> f32 {
  let depthMm = h / share;
  let grain = grainOffset(c);
  let flowing = flowingDepthMm(levelMm(depthMm, grain), grain);
  // Flow leaves the residual film behind, so no edge holds less.
  let holds = max(pinningDepthMm(aheadMm), p.residualFilmMm);
  if (flowing <= holds) { return share; }
  return min(1.0, h / (holds + (depthMm - flowing)));
}

// A cell too dry to have a share counts whole.
fn shareOf(c: u32) -> f32 {
  let share = wettedShare[c];
  return select(1.0, share, share > 0.0);
}

// Set-up 1: level, flowing depth, film surface, the tension its cover takes
// off; a and w. A dry cell has no surface to cover, emptied last: ahead of the
// sums it changes how the compiler rounds them, and the twin parts (T38).
fn setUpCellsAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let grain = grainOffset(c);
  let h = surfaceWaterMm[c];
  let top = grainSortedMm[grain + 15u];
  var level = grainSortedMm[grain];
  var flowing = 0.0;
  let share = shareOf(c);
  let loss = min(p.tensionLossMost * min(1.0, surfaceCoverage[c] / share), p.tensionLossCap);
  if (h > 0.0) {
    level = levelMm(h / share, grain);
    flowing = flowingDepthMm(level, grain);
  }
  let wet = h > p.dryDepthMm;
  cell[c] = vec4f(level, flowing, select(top, level, wet), select(0.0, loss, wet));
  if (!wet) { surfaceCoverage[c] = 0.0; }
  coef[c] = vec4f(share * heightsUnder(level, grain), 0.0, 0.0, select(0.0, 1.0, wet));
}

// The share of the cell's 16 heights under its level, at least one: times
// its wetted share, a = ∂h/∂η.
fn heightsUnder(level: f32, grain: u32) -> f32 {
  var below = 0.0;
  for (var k = 0u; k < 16u; k += 1u) {
    if (grainSortedMm[grain + k] < level) { below += 1.0; }
  }
  return max(1.0, below) / 16.0;
}

// The dissolved vehicle's concentration, g/L: (1 − b) G / h; 0 where dry.
fn dissolvedGPerL(c: u32) -> f32 {
  let h = surfaceWaterMm[c];
  let vehicle = vehicleGPerM2[c];
  if (!(h > p.dryDepthMm && vehicle > 0.0)) { return 0.0; }
  return ((1.0 - depositSetFraction[c]) * vehicle) / h;
}

// The pull's face from a to b: N / g, as setUpPullFaces in the twin.
fn pullFace(a: u32, b: u32, tiltDrag: f32) -> f32 {
  let coefA = coef[a];
  let coefB = coef[b];
  if (!(coefA.w > 0.0 && coefB.w > 0.0)) { return 0.0; }
  let lossA = cell[a].w;
  let lossB = cell[b].w;
  let fromA = lossA >= lossB;
  let leavesMm = select(cell[b].y, cell[a].y, fromA);
  if (leavesMm <= p.dryDepthMm) { return 0.0; }
  let cA = surfaceCoverage[a] / surfaceWaterMm[a];
  let cB = surfaceCoverage[b] / surfaceWaterMm[b];
  var up = select(cB, cA, fromA);
  if (lossA == lossB) { up = (cA + cB) * 0.5; }
  if (!(up > 0.0)) { return 0.0; }
  let share = (bristlesOver(a).x + bristlesOver(b).x) * 0.5;
  let thick = scale[2u * select(b, a, fromA)];
  let dragPerS = (3.0 * (p.viscosityMm2PerS * thick)) / (leavesMm * leavesMm);
  let viscous = 1.0 + p.dtS * (dragPerS * (1.0 + 3.0 * share));
  let leastShare = min(coefA.x, coefB.x);
  let most = p.mobilityMost * leastShare;
  let d = max(max(viscous, (p.dtS * leavesMm) / most), tiltDrag / leastShare);
  return (((1.5 * up) * p.dtS) / d) / p.gravityMmPerS2;
}

// The pull's set-up 1: each face's N / g into known, east and south.
fn setUpPullFacesAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  var faces = vec2f(0.0);
  if (id.x + 1u < p.nx) { faces.x = pullFace(c, c + 1u, p.tiltDragRight); }
  if (id.y + 1u < p.ny) { faces.y = pullFace(c, c + p.nx, p.tiltDragNear); }
  known[c] = faces;
}

// The pull's set-up 2: level 0 of the pull's system: a = 1/λ, the faces,
// w = 0; the first iterate (Π⁰, g Π⁰) and the right-hand side (a Π⁰, 0).
fn setUpPullCellsAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  var a = 1.0;
  if (surfaceWaterMm[c] > p.dryDepthMm) { a = shareOf(c) / p.tensionLossMost; } // 1 / λ = φ / Π_s
  let loss = cell[c].w;
  let faces = known[c];
  coef[c] = vec4f(a, faces.x, faces.y, 0.0);
  x[c] = vec2f(loss, p.gravityMmPerS2 * loss);
  rhs[c] = vec2f(a * loss, 0.0);
}

// After the pull's cycles: Π at the step's end within [0, the cap] in place
// of Π⁰, and the head's a and w back in coef.
fn takePullAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let own = cell[c];
  let wet = surfaceWaterMm[c] > p.dryDepthMm;
  cell[c] = vec4f(own.xyz, min(max(x[c].x, 0.0), p.tensionLossCap));
  coef[c] = vec4f(shareOf(c) * heightsUnder(own.x, grainOffset(c)), 0.0, 0.0, select(0.0, 1.0, wet));
}

// Set-up 2: the first iterate (η⁰, P⁰) and equation 2's right-hand side.
fn setUpHeadAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let own = cell[c];
  let s = own.z;
  let dryOwn = (1.0 - coef[c].w) * s;
  var tension = 0.0;
  var dryTops = 0.0;
  var nbs = array<u32, 4>(0u, 0u, 0u, 0u);
  var count = 0u;
  if (id.x + 1u < p.nx) { nbs[count] = c + 1u; count += 1u; }
  if (id.x > 0u) { nbs[count] = c - 1u; count += 1u; }
  if (id.y + 1u < p.ny) { nbs[count] = c + p.nx; count += 1u; }
  if (id.y > 0u) { nbs[count] = c - p.nx; count += 1u; }
  for (var k = 0u; k < count; k += 1u) {
    let nb = nbs[k];
    let sNb = cell[nb].z;
    let dryNb = (1.0 - coef[nb].w) * sNb;
    tension = tension + (s - sNb);
    dryTops = dryTops + (dryOwn - dryNb);
  }
  let gEta = p.gravityMmPerS2 * own.x;
  let capTerm = p.capPerArea * tension;
  x[c] = vec2f(own.x, gEta + capTerm);
  rhs[c] = vec2f(0.0, p.capPerArea * dryTops);
}

// The implicit drag D of water dragMm deep under a lid share, and no less
// than keeps the face's mobility under \`most\`, nor than tiltDrag; (M, D).
fn mobility(faceDepthMm: f32, dragMm: f32, share: f32, most: f32, thick: f32, tiltDrag: f32) -> vec2f {
  let dragPerS = (3.0 * (p.viscosityMm2PerS * thick)) / (dragMm * dragMm);
  let viscous = 1.0 + p.dtS * (dragPerS * (1.0 + 3.0 * share));
  let d = max(max(viscous, (p.dtS * max(faceDepthMm, dragMm)) / most), tiltDrag);
  return vec2f(select(0.0, (p.dtS * faceDepthMm) / d, faceDepthMm > p.dryDepthMm), d);
}

// The face from a to b: (M mm·s, K mm²/s), as faceCoefficients in the twin.
// (its downhill drive goes into K in setUpFacesAt).
fn faceCoefficients(a: u32, b: u32, axis: u32, oldFlux: f32, downhillMmPerS2: f32) -> vec2f {
  let dt = p.dtS;
  let dx = p.cellMm;
  let dry = p.dryDepthMm;
  let nu = p.viscosityMm2PerS;
  let atA = cell[a];
  let atB = cell[b];
  let coefA = coef[a];
  let coefB = coef[b];
  let wetA = coefA.w > 0.0;
  let wetB = coefB.w > 0.0;
  // The step's most mobility, by the smaller wetted share of the two cells.
  let leastShare = min(coefA.x, coefB.x);
  let most = p.mobilityMost * leastShare;
  let tiltDrag = select(p.tiltDragNear, p.tiltDragRight, axis == 1u) / leastShare;
  // The liquid's viscosity over the water's, of the cell a face drags.
  let thickA = scale[2u * a];
  let thickB = scale[2u * b];
  let headDrop = (x[a].y - x[b].y) + downhillMmPerS2 * dx;
  let faceDepthMm = select(atB.y, atA.y, headDrop >= 0.0);
  let wet = wetA && wetB;
  var pull = 0.0;
  var overA = vec3f(0.0);
  var overB = vec3f(0.0);
  if (wet) {
    pull = 1.5 * (atA.w - atB.w);
    overA = bristlesOver(a);
    overB = bristlesOver(b);
  }
  let lidShare = (overA.x + overB.x) * 0.5;
  if (lidShare > 0.0) {
    let lidMmPerS = (overA[axis] + overB[axis]) * 0.5;
    let lidMm = select(atB.y, atA.y, lidMmPerS >= 0.0);
    if (lidMm > dry) {
      let thick = select(thickB, thickA, lidMmPerS >= 0.0);
      let dragPerS = (3.0 * (nu * thick)) / (lidMm * lidMm);
      let md = mobility(faceDepthMm, lidMm, lidShare, most, thick, tiltDrag);
      let drive = pull / dx + (2.0 * dragPerS) * (lidMm * lidMmPerS);
      return vec2f(md.x, (oldFlux + dt * drive) / md.y);
    }
  }
  if (pull != 0.0) {
    var headPart = 0.0;
    if (faceDepthMm > dry) { headPart = (faceDepthMm * headDrop) / dx; }
    let driven = oldFlux + dt * (headPart + pull / dx);
    let leavesMm = select(atB.y, atA.y, driven >= 0.0);
    if (leavesMm <= dry) { return vec2f(0.0); }
    let md = mobility(faceDepthMm, leavesMm, 0.0, most, select(thickB, thickA, driven >= 0.0), tiltDrag);
    return vec2f(md.x, (oldFlux + dt * (pull / dx)) / md.y);
  }
  if (faceDepthMm <= dry) { return vec2f(0.0); }
  // Onto a dry surface only past its pinning depth, and only once the water
  // has crossed its own cell (scale[2c + 1], from setUpEdge).
  let edgeA = scale[2u * a + 1u];
  let edgeB = scale[2u * b + 1u];
  if (headDrop > 0.0 && !wetB && (edgeA < 1.0 || faceDepthMm <= edgeB)) { return vec2f(0.0); }
  if (headDrop < 0.0 && !wetA && (edgeB < 1.0 || faceDepthMm <= edgeA)) { return vec2f(0.0); }
  let md = mobility(faceDepthMm, faceDepthMm, 0.0, most, select(thickB, thickA, headDrop >= 0.0), tiltDrag);
  return vec2f(md.x, oldFlux / md.y);
}

// Set-up 3: each face's M into coef, its K into known.
fn setUpFacesAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let old = fluxMm2PerS[c];
  var east = vec2f(0.0);
  var south = vec2f(0.0);
  if (id.x + 1u < p.nx) {
    east = faceCoefficients(c, c + 1u, 1u, old.x, p.downhillRightMmPerS2);
    east.y += east.x * p.downhillRightMmPerS2;
  }
  if (id.y + 1u < p.ny) {
    south = faceCoefficients(c, c + p.nx, 2u, old.y, p.downhillNearMmPerS2);
    south.y += south.x * p.downhillNearMmPerS2;
  }
  let own = coef[c];
  coef[c] = vec4f(own.x, east.x, south.x, own.w);
  known[c] = vec2f(east.y, south.y);
}

// Set-up 4: rEta = a η⁰ − (dt/dx) Σ_out K.
fn setUpRhsAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let own = known[c];
  var west = 0.0;
  var north = 0.0;
  if (id.x > 0u) { west = known[c - 1u].x; }
  if (id.y > 0u) { north = known[c - p.nx].y; }
  let out = ((own.x + own.y) - west) - north;
  let stored = coef[c].x * cell[c].x;
  let moved = p.dtPerCell * out;
  rhs[c] = vec2f(stored - moved, rhs[c].y);
}

// The fluxes from the solved head: q⁺ = K − M (P_b − P_a) / dx.
fn solvedFluxesAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let own = coef[c];
  let head = x[c].y;
  var q = known[c];
  if (id.x + 1u < p.nx) {
    let flow = own.y * (x[c + 1u].y - head);
    q.x = q.x - flow / p.cellMm;
  }
  if (id.y + 1u < p.ny) {
    let flow = own.z * (x[c + p.nx].y - head);
    q.y = q.y - flow / p.cellMm;
  }
  known[c] = q;
}

// The limit in two passes, then the move (surfaceFlow.twin.ts, "The
// limit"). First the stats: 1 substep.
@compute @workgroup_size(1)
fn clearStats() {
  atomicStore(&stats[0], 1u);
}

const netMargin = 0.98; // surfaceFlow.twin.ts
const countMargin = 1.01;

fn outflowMm(c: u32, i: u32, j: u32) -> f32 {
  let own = known[c];
  var west = 0.0;
  var north = 0.0;
  if (i > 0u) { west = known[c - 1u].x; }
  if (j > 0u) { north = known[c - p.nx].y; }
  return p.dtPerCell * (((max(own.x, 0.0) + max(own.y, 0.0)) + max(-west, 0.0)) + max(-north, 0.0));
}

fn availableMm(c: u32) -> f32 {
  return wettedShare[c] * max(0.0, cell[c].y - p.residualFilmMm);
}

// A = min(1, avail / out).
fn limitGrossAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let outMm = outflowMm(c, id.x, id.y);
  let avail = availableMm(c);
  scale[2u * c] = select(1.0, avail / outMm, outMm > avail);
}

// B = min(1, min(avail + in_g (N − 1)/N, 0.98 N h⁰) / out).
fn limitNetAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let outMm = outflowMm(c, id.x, id.y);
  let avail = availableMm(c);
  let own = known[c];
  var east = 0.0;
  var south = 0.0;
  var west = 0.0;
  var north = 0.0;
  if (id.x + 1u < p.nx) { east = max(-own.x, 0.0) * scale[2u * (c + 1u)]; }
  if (id.y + 1u < p.ny) { south = max(-own.y, 0.0) * scale[2u * (c + p.nx)]; }
  if (id.x > 0u) { west = max(known[c - 1u].x, 0.0) * scale[2u * (c - 1u)]; }
  if (id.y > 0u) { north = max(known[c - p.nx].y, 0.0) * scale[2u * (c - p.nx)]; }
  let inMm = p.dtPerCell * (((east + south) + west) + north);
  let n = p.transportSubsteps;
  let passOn = (n - 1.0) / n;
  let h0 = surfaceWaterMm[c];
  let passed = inMm * passOn;
  let held = (netMargin * n) * h0;
  // Never under 0: one cell with less than no water made B infinite, its
  // neighbours' flux 0 × ∞, and the next solve emptied the whole sheet.
  let allowed = max(0.0, min(avail + passed, held));
  scale[2u * c + 1u] = select(1.0, allowed / outMm, outMm > allowed);
}

// A flux from a to b when positive, by what its donor has to give.
fn scaled(flux: f32, a: u32, b: u32) -> f32 {
  return flux * select(scale[2u * b + 1u], scale[2u * a + 1u], flux > 0.0);
}

// The scaled fluxes move the water; each cell keeps its east and south ones;
// and the transport's substeps, ⌈1.01 max(out / h⁰, in / h¹)⌉.
fn applyFluxesAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let own = known[c];
  var east = 0.0;
  var south = 0.0;
  var west = 0.0;
  var north = 0.0;
  if (id.x + 1u < p.nx) { east = scaled(own.x, c, c + 1u); }
  if (id.y + 1u < p.ny) { south = scaled(own.y, c, c + p.nx); }
  if (id.x > 0u) { west = scaled(known[c - 1u].x, c - 1u, c); }
  if (id.y > 0u) { north = scaled(known[c - p.nx].y, c - p.nx, c); }
  let net = ((west - east) + north) - south;
  let h0 = surfaceWaterMm[c];
  let h1 = max(0.0, h0 + p.dtPerCell * net);
  surfaceWaterMm[c] = h1;
  // Water that has just arrived has crossed as little as a cell counts; the
  // next step's set-up takes it as far as it stands too deep.
  if (!(h1 > p.dryDepthMm)) { wettedShare[c] = 0.0; } else if (!(wettedShare[c] > 0.0)) { wettedShare[c] = p.leastWettedShare; }
  fluxMm2PerS[c] = vec2f(east, south);
  let outMm = p.dtPerCell * (((max(east, 0.0) + max(south, 0.0)) + max(-west, 0.0)) + max(-north, 0.0));
  let inMm = p.dtPerCell * (((max(-east, 0.0) + max(-south, 0.0)) + max(west, 0.0)) + max(north, 0.0));
  var ratio = 0.0;
  if (outMm > 0.0 && h0 > 0.0) { ratio = outMm / h0; }
  if (inMm > 0.0 && h1 > 0.0) { ratio = max(ratio, inMm / h1); }
  let count = u32(ceil(countMargin * ratio));
  if (count > 1u) { atomicMax(&stats[0], min(count, u32(p.transportSubsteps))); }
}

// What the passes above leave in a bare cell (no water, no share, none wet
// around it), in the tiles that have just left the set: the fields the flow
// keeps, and its scratch. The multigrid resets its own.
fn retireAt(id: vec2u) {
  let at = cellOf(id);
  if (at < 0) { return; }
  let c = u32(at);
  let grain = grainOffset(c);
  fluxMm2PerS[c] = vec2f(0.0);
  wettedShare[c] = 0.0;
  surfaceCoverage[c] = 0.0;
  cell[c] = vec4f(grainSortedMm[grain], 0.0, grainSortedMm[grain + 15u], 0.0);
  known[c] = vec2f(0.0);
  scale[2u * c] = 1.0;
  scale[2u * c + 1u] = 1.0;
}

// Cell \`local\` of the tile at \`slot\` of the buffer's lists.
fn tileCell(slot: u32, local: vec3u) -> vec2u {
  let across = (p.nx + tileSide - 1u) / tileSide;
  let t = tiles[slot];
  return vec2u(t % across, t / across) * tileSide + local.xy;
}

fn tileCount() -> u32 {
  return ((p.nx + tileSide - 1u) / tileSide) * ((p.ny + tileSide - 1u) / tileSide);
}

// The entry points: workgroup wg of g takes tiles wg, wg + g, ... of a list.
@compute @workgroup_size(16, 16)
fn setUpEdge(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpEdgeAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpCells(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpCellsAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpPullFaces(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpPullFacesAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpPullCells(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpPullCellsAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn takePull(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { takePullAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpHead(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpHeadAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpFaces(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpFacesAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn setUpRhs(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { setUpRhsAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn solvedFluxes(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { solvedFluxesAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn limitGross(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { limitGrossAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn limitNet(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { limitNetAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn applyFluxes(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) { applyFluxesAt(tileCell(4u + k, local)); }
}

@compute @workgroup_size(16, 16)
fn retire(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[1]; k += g.x) { retireAt(tileCell(4u + tileCount() + k, local)); }
}
`,ar=Math.fround,or={head:1/16,pull:1},[sr,cr]=[0,1],lr=async(e,t,n,r,i,a)=>{if(!a)throw Error(`the surface flow runs on a tile list`);let s=tr(e,n,void 0,{list:a,bareStore:[or.head,or.pull]}),c=zt(e,`surfaceFlow cells`,n,4),l=zt(e,`surfaceFlow known flux`,n,2),u=zt(e,`surfaceFlow outflow scales`,n,2),d=new ArrayBuffer(96),f=new Uint32Array(d),p=new Float32Array(d);f[0]=n.nx,f[1]=n.ny,p[2]=n.cellMm;let m=Bt(e,`surfaceFlow params`,96),h=r,g=ce(r),_=e=>{h=e,g=ce(e),p[4]=g.squareMmPerS2,p[5]=e.viscosityMm2PerS,p[6]=e.dryDepthMm,p[7]=e.residualFilmMm,p[8]=X(e),p[9]=e.contactAngleDryDeg*Math.PI/180,p[10]=pe(de(e)),p[12]=xe(Z(e),e),p[13]=xe(e.tensionLossCapNPerM,e),p[14]=g.rightMmPerS2,p[17]=g.nearMmPerS2,p[18]=8,p[19]=ke,p[20]=490,p[21]=ye};_(r);let v=[`setUpCells`,`setUpHead`,`setUpFaces`,`setUpRhs`,`solvedFluxes`,`limitGross`,`applyFluxes`,`setUpPullFaces`,`setUpPullCells`,`takePull`,`limitNet`,`clearStats`,`setUpEdge`,`retire`],[y,b]=await Promise.all([s,Vt(e,ir,`surfaceFlow`,v)]),x={0:m,1:t(`surfaceWaterMm`),2:t(`surfaceFluxMm2PerS`),3:t(`paperWaterMm`),4:t(o),5:t(B),6:t(P),7:t(ge),8:c,9:l,10:u,11:y.x,12:y.rhs,13:y.coef,14:t(w),15:t(C),16:t(H),17:a.buffer},S=[[0,1,4,8,13,15,16],[0,8,11,12,13],[0,2,7,8,9,10,11,13],[0,8,9,12,13],[0,9,11,13],[0,8,9,10,15],[0,1,2,9,10,14,15],[0,1,7,8,9,10,13,16],[0,1,8,9,11,12,13,15],[0,1,4,8,11,13,15],[0,1,8,9,10,15],[14],[0,1,3,4,5,6,10,15],[0,2,4,8,9,10,15,16]],T=v.indexOf(`clearStats`),E=b.map((t,n)=>e.createBindGroup({label:`surfaceFlow ${v[n]}`,layout:t.getBindGroupLayout(0),entries:[...S[n],...n===T?[]:[17]].map(e=>({binding:e,resource:{buffer:x[e]}}))})),D=(e,t)=>{e.setPipeline(b[t]),e.setBindGroup(0,E[t]),e.dispatchWorkgroups(a.workgroups)},O=3,ee=0;return{info:Ae,prepare(t,r,i=0){let a=xe(h.surfaceTensionNPerM,h),o=qn(y.levels[0],t,g.squareMmPerS2,a);p[3]=t,p[11]=o.capillaryPerAreaPerS2,p[15]=ar(t/n.cellMm),p[22]=De(g.rightMmPerS2,t,n.cellMm),p[23]=De(g.nearMmPerS2,t,n.cellMm),O=Te(t),ee=i,p[16]=ar(ar(ar(Ee(t))*ar(ar(n.cellMm)*ar(n.cellMm)))/ar(ar(t)*ar(g.squareMmPerS2))),e.queue.writeBuffer(m,0,d),y.prepare(t,g.squareMmPerS2,a)},setParams:_,recordRetire(e){D(e,v.indexOf(`retire`)),y.recordRetire(e)},recordSubstep(e){e.setPipeline(b[T]),e.setBindGroup(0,E[T]),e.dispatchWorkgroups(1),D(e,12),D(e,0),ee>0&&(D(e,7),D(e,8),y.recordCoefficients(e,cr),y.recordCycles(e,ee),D(e,9));for(let t=1;t<4;t+=1)D(e,t);y.recordCoefficients(e,sr),y.recordCycles(e,O),D(e,4),D(e,5),D(e,10),D(e,6)},destroy(){y.destroy();for(let e of[c,l,u,m])e.destroy()}}},ur=`// Paint off the low edges of a tilted board. The model and what it leaves
// out: edgeDrip.twin.ts. Recorded only while the board is tilted.

struct Params {
  nx: u32,
  ny: u32,
  pigmentCount: u32,
  column: u32,        // the cells beside the low side edge
  row: u32,           // and beside the low near or far one
  columnHoldsMm: f32, // how deep water stands there before it drips
  rowHoldsMm: f32,
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> suspendedPigmentGPerM2: array<f32>;
@group(0) @binding(3) var<storage, read_write> vehicleGPerM2: array<f32>;
@group(0) @binding(4) var<storage, read> depositSetFraction: array<f32>;

// The column's cells first, the corner among them, then the row's others.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ny + p.nx) { return; }
  var cell = vec2u(p.column, id.x);
  var holdsMm = p.columnHoldsMm;
  if (id.x >= p.ny) {
    cell = vec2u(id.x - p.ny, p.row);
    if (cell.x == p.column) { return; }
    holdsMm = p.rowHoldsMm;
  } else if (id.x == p.row) {
    holdsMm = min(p.columnHoldsMm, p.rowHoldsMm);
  }
  let c = cell.y * p.nx + cell.x;
  let depthMm = surfaceWaterMm[c];
  if (!(depthMm > holdsMm)) { return; }
  let gone = 1.0 - holdsMm / depthMm;
  surfaceWaterMm[c] = holdsMm;
  let vehicle = vehicleGPerM2[c];
  let dissolved = (1.0 - depositSetFraction[c]) * vehicle;
  vehicleGPerM2[c] = vehicle - dissolved * gone;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    let afloat = suspendedPigmentGPerM2[i];
    suspendedPigmentGPerM2[i] = afloat - afloat * gone;
  }
}
`,dr=1e9,fr=async(e,t,n,r)=>{let[i]=await Vt(e,ur,`edgeDrip`),a=new ArrayBuffer(32),o=new Uint32Array(a),s=new Float32Array(a);o.set([n.nx,n.ny,A]);let c=Bt(e,`edgeDrip params`,32),l=!1,u=t=>{let r=mn(n.nx,n.ny,t);l=Number.isFinite(Math.min(r.columnHoldsMm,r.rowHoldsMm)),o[3]=r.column,o[4]=r.row,s[5]=Math.min(dr,r.columnHoldsMm),s[6]=Math.min(dr,r.rowHoldsMm),e.queue.writeBuffer(c,0,a)};u(r);let d=e.createBindGroup({label:`edgeDrip`,layout:i.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:c}},{binding:1,resource:{buffer:t(`surfaceWaterMm`)}},{binding:2,resource:{buffer:t(`suspendedPigmentGPerM2`)}},{binding:3,resource:{buffer:t(B)}},{binding:4,resource:{buffer:t(P)}}]});return{info:hn,setParams:u,recordSubstep(e){l&&(e.setPipeline(i),e.setBindGroup(0,d),e.dispatchWorkgroups(Math.ceil((n.nx+n.ny)/64)))},destroy(){c.destroy()}}},pr=`// Pigment riding the surface water. The model is in its twin,
// transport.twin.ts; these passes do the same arithmetic, on the active
// tiles (stack/tiles.wgsl): outside them no water moved, so nothing changes.
// Recorded \`slots\` times a flow substep, substep k of n moves 1/n of each
// face's water; n is the count the flow wrote (water/surfaceRole.ts), and a
// slot past it returns at once.
//
// Pigment is stored per cell, the cell's values together: pigment k of cell c
// is at c * pigmentCount + k, in g/m².

struct Params {
  nx: u32,
  ny: u32,
  cellMm: f32,
  dtS: f32, // one substep: the surface flow's
  pigmentCount: u32,
  tilesX: u32, // tiles across (stack/tiles.wgsl)
  substep: u32, // k: this slot's
  slots: u32, // recorded this flow substep (maxTransportSubsteps)
  // What fills a fresh surface (the twin, fillSurface).
  dryDepthMm: f32,
  halfLossGPerL: f32,
  fillLPerGPerS: f32,
  tradedPerCrossing: f32, // transport.ts
  // g of plain vehicle a g of pigment k adds, at [k / 4][k % 4]; maxPigments / 4
  // (pigment/palette.ts).
  dispersant: array<vec4f, 3>,
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read> fluxMm2PerS: array<vec2f>; // as the flow applied it
@group(0) @binding(3) var<storage, read_write> pigmentGPerM2: array<f32>;
@group(0) @binding(4) var<storage, read_write> beforeGPerM2: array<f32>; // scratch
// The paint's vehicle, the share of it the dried gum holds, and scratch, each
// cell as the substep finds it: (its dissolved vehicle and its cover, both per
// area, the water that leaves it and the water it held, mm).
@group(0) @binding(5) var<storage, read_write> vehicleGPerM2: array<f32>;
@group(0) @binding(6) var<storage, read_write> found: array<vec4f>;
@group(0) @binding(7) var<storage, read> depositSetFraction: array<f32>;
// The active tiles: the count, then the list (stack/tiles.wgsl).
@group(0) @binding(8) var<storage, read> tiles: array<u32>;
// The flow's stats: [0] its transport substeps (water/surfaceRole.ts).
@group(0) @binding(9) var<storage, read> stats: array<u32, 4>;
// How much of the surface the vehicle covers, per area of the cell, and how
// much of the cell the water has crossed (transport.ts, surfaceFlow.ts).
@group(0) @binding(10) var<storage, read_write> surfaceCoverage: array<f32>;
@group(0) @binding(11) var<storage, read> wettedShare: array<f32>;

// n, this step's transport substeps.
fn substeps() -> u32 {
  return min(p.slots, max(1u, stats[0]));
}

const tileSide = 16u; // stack/tiles.gpu.ts

// Cell \`local\` of tile t.
fn tileCell(t: u32, local: vec3u) -> vec2u {
  return vec2u((t % p.tilesX) * tileSide + local.x, (t / p.tilesX) * tileSide + local.y);
}

// The pigment goes back and forth between its field and the scratch: a
// substep reads one and writes the other, so it copies nothing. The last must
// write the field, and the count n is known only here, so the buffers go by
// what is left: with an odd number of substeps to go, this one included, it
// reads the scratch. An odd n therefore starts with one copy (startAt).
fn readsScratch() -> bool { return (substeps() - p.substep) % 2u == 1u; }

fn pigmentBefore(i: u32, scratch: bool) -> f32 {
  if (scratch) { return beforeGPerM2[i]; }
  return pigmentGPerM2[i];
}

// Before the first substep: that one copy of the pigment.
fn startAt(id: vec2u) {
  let base = (id.y * p.nx + id.x) * p.pigmentCount;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    beforeGPerM2[base + k] = pigmentGPerM2[base + k];
  }
}

// Pass 1: each cell as it is, so every cell reads the same snapshot.
fn snapshotAt(id: vec2u) {
  let c = id.y * p.nx + id.x;
  found[c] = vec4f(
    (1.0 - depositSetFraction[c]) * vehicleGPerM2[c],
    surfaceCoverage[c],
    waterMoved(id.x, id.y),
  );
}

// The water that leaves a cell in this substep (x), and what it held before (y), in mm.
fn waterMoved(i: u32, j: u32) -> vec2f {
  let c = j * p.nx + i;
  var east = 0.0;
  var south = 0.0;
  var west = 0.0;
  var north = 0.0;
  if (i + 1u < p.nx) { east = fluxMm2PerS[c].x; }
  if (j + 1u < p.ny) { south = fluxMm2PerS[c].y; }
  if (i > 0u) { west = fluxMm2PerS[c - 1u].x; }
  if (j > 0u) { north = fluxMm2PerS[c - p.nx].y; }
  let dtOverDx = p.dtS / p.cellMm;
  let outMm = dtOverDx * (max(east, 0.0) + max(south, 0.0) + max(-west, 0.0) + max(-north, 0.0));
  let inMm = dtOverDx * (max(-east, 0.0) + max(-south, 0.0) + max(west, 0.0) + max(north, 0.0));
  let share = 1.0 / f32(substeps());
  let left = 1.0 - f32(p.substep) * share;
  return vec2f(share * outMm, surfaceWaterMm[c] + left * (outMm - inMm));
}

// The fraction of neighbour nb's water that came toward us: mm of it moved / mm it held.
fn inflowFraction(nb: u32, mm: f32) -> f32 {
  if (mm <= 0.0) { return 0.0; }
  let before = found[nb].w;
  return select(0.0, mm / before, before > 0.0);
}

// The water cells a and b trade both ways over a face that crossingMm crossed
// (the twin, "Dispersion").
fn traded(a: u32, b: u32, crossingMm: f32) -> f32 {
  let kept = min(found[a].w - found[a].z, found[b].w - found[b].z);
  return max(0.0, min(p.tradedPerCrossing * abs(crossingMm), 0.25 * kept));
}

fn keptOf(goneMm: f32, beforeMm: f32) -> f32 {
  return max(0.0, select(1.0, 1.0 - goneMm / beforeMm, beforeMm > 0.0));
}

// Pass 2: each cell keeps what did not leave and gathers what came in.
fn gatherAt(id: vec2u) {
  let i = id.x;
  let j = id.y;
  let c = j * p.nx + i;
  let own = found[c];
  let moved = own.zw;
  let dtOverDx = (1.0 / f32(substeps())) * (p.dtS / p.cellMm);
  // Each face's water toward us, mm (less than 0: away), and its trade:
  // east, south, west, north.
  var inMm = vec4f(0.0);
  var trades = vec4f(0.0);
  if (i + 1u < p.nx) { inMm.x = -dtOverDx * fluxMm2PerS[c].x; trades.x = traded(c, c + 1u, inMm.x); }
  if (j + 1u < p.ny) { inMm.y = -dtOverDx * fluxMm2PerS[c].y; trades.y = traded(c, c + p.nx, inMm.y); }
  if (i > 0u) { inMm.z = dtOverDx * fluxMm2PerS[c - 1u].x; trades.z = traded(c, c - 1u, inMm.z); }
  if (j > 0u) { inMm.w = dtOverDx * fluxMm2PerS[c - p.nx].y; trades.w = traded(c, c - p.nx, inMm.w); }
  let keep = keptOf(moved.x + trades.x + trades.y + trades.z + trades.w, moved.y);
  let fromEast = inflowFraction(c + 1u, max(0.0, inMm.x) + trades.x);
  let fromSouth = inflowFraction(c + p.nx, max(0.0, inMm.y) + trades.y);
  let fromWest = inflowFraction(c - 1u, max(0.0, inMm.z) + trades.z);
  let fromNorth = inflowFraction(c - p.nx, max(0.0, inMm.w) + trades.w);
  let n = p.pigmentCount;
  let scratch = readsScratch();
  for (var k = 0u; k < n; k += 1u) {
    var mass = keep * pigmentBefore(c * n + k, scratch);
    if (fromEast > 0.0) { mass += fromEast * pigmentBefore((c + 1u) * n + k, scratch); }
    if (fromSouth > 0.0) { mass += fromSouth * pigmentBefore((c + p.nx) * n + k, scratch); }
    if (fromWest > 0.0) { mass += fromWest * pigmentBefore((c - 1u) * n + k, scratch); }
    if (fromNorth > 0.0) { mass += fromNorth * pigmentBefore((c - p.nx) * n + k, scratch); }
    if (scratch) { pigmentGPerM2[c * n + k] = mass; } else { beforeGPerM2[c * n + k] = mass; }
  }
  // The vehicle: what the dried gum holds stays, the dissolved part moves as
  // a pigment does.
  var arrived = 0.0;
  if (fromEast > 0.0) { arrived += fromEast * found[c + 1u].x; }
  if (fromSouth > 0.0) { arrived += fromSouth * found[c + p.nx].x; }
  if (fromWest > 0.0) { arrived += fromWest * found[c - 1u].x; }
  if (fromNorth > 0.0) { arrived += fromNorth * found[c - p.nx].x; }
  if (arrived > 0.0 || (keep < 1.0 && own.x > 0.0)) {
    vehicleGPerM2[c] = (vehicleGPerM2[c] - own.x) + (keep * own.x + arrived);
  }
  // The cover: all of it, with the water alone.
  var covered = keptOf(moved.x, moved.y) * own.y;
  if (inMm.x > 0.0) { covered += inflowFraction(c + 1u, inMm.x) * found[c + 1u].y; }
  if (inMm.y > 0.0) { covered += inflowFraction(c + p.nx, inMm.y) * found[c + p.nx].y; }
  if (inMm.z > 0.0) { covered += inflowFraction(c - 1u, inMm.z) * found[c - 1u].y; }
  if (inMm.w > 0.0) { covered += inflowFraction(c - p.nx, inMm.w) * found[c - p.nx].y; }
  surfaceCoverage[c] = covered;
}

// Once the water has moved: each wet cell's surface fills for the step from
// the paint under it (the twin, fillSurface; transport.ts, coverageAfter).
fn fillAt(id: vec2u) {
  let c = id.y * p.nx + id.x;
  let h = surfaceWaterMm[c];
  if (!(h > p.dryDepthMm)) { return; } // the flow empties a dry cell's
  var fills = (1.0 - depositSetFraction[c]) * vehicleGPerM2[c];
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    fills += p.dispersant[k / 4u][k % 4u] * pigmentGPerM2[c * p.pigmentCount + k];
  }
  let gPerL = max(0.0, fills) / h;
  let share = select(1.0, wettedShare[c], wettedShare[c] > 0.0);
  let theta = surfaceCoverage[c] / share; // past 1 too: the twin
  let sum = gPerL + p.halfLossGPerL;
  let rest = gPerL / sum;
  let kept = exp(-((p.fillLPerGPerS * sum) * p.dtS));
  surfaceCoverage[c] = share * (rest + (theta - rest) * kept);
}

// The entry points: each workgroup takes tiles wg, wg + G, ... of the list.
@compute @workgroup_size(16, 16)
fn start(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  if (!readsScratch()) { return; }
  for (var k = wg.x; k < tiles[0]; k += g.x) {
    let id = tileCell(tiles[4u + k], local);
    if (id.x < p.nx && id.y < p.ny) { startAt(id); }
  }
}

@compute @workgroup_size(16, 16)
fn fill(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  for (var k = wg.x; k < tiles[0]; k += g.x) {
    let id = tileCell(tiles[4u + k], local);
    if (id.x < p.nx && id.y < p.ny) { fillAt(id); }
  }
}

@compute @workgroup_size(16, 16)
fn snapshot(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  if (p.substep >= substeps()) { return; }
  for (var k = wg.x; k < tiles[0]; k += g.x) {
    let id = tileCell(tiles[4u + k], local);
    if (id.x < p.nx && id.y < p.ny) { snapshotAt(id); }
  }
}

@compute @workgroup_size(16, 16)
fn gather(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) g: vec3u, @builtin(local_invocation_id) local: vec3u) {
  if (p.substep >= substeps()) { return; }
  for (var k = wg.x; k < tiles[0]; k += g.x) {
    let id = tileCell(tiles[4u + k], local);
    if (id.x < p.nx && id.y < p.ny) { gatherAt(id); }
  }
}
`,mr=async(e,t,n,r,i,a)=>{if(!a)throw Error(`transport runs on a tile list`);let[o,s,c,l]=await Vt(e,pr,`transport`,[`snapshot`,`gather`,`start`,`fill`]),u=zt(e,`pigment before transport`,n,A),d=new ArrayBuffer(96),f=new Uint32Array(d),p=new Float32Array(d);f[0]=n.nx,f[1]=n.ny,p[2]=n.cellMm,f[4]=A,f[5]=a.tilesX;let m=(e,t)=>{p[8]=e.dryDepthMm,p[9]=e.tensionHalfLossGPerL,p[10]=e.surfaceFillLPerGPerS,p[11]=W(n.cellMm,e),p.set(We(t.pigments.pigments),12)};m(r,i);let h=zt(e,`cells before transport`,n,4),g=t(`suspendedPigmentGPerM2`),_=t(B),v=t(w),y=t(H),b=t(`surfaceWaterMm`),x=t(P),S=Array.from({length:8},(n,r)=>{let i=Bt(e,`transport params ${r}`,d.byteLength);return{params:i,snapshotGroup:e.createBindGroup({label:`transport snapshot ${r}`,layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:b}},{binding:2,resource:{buffer:t(`surfaceFluxMm2PerS`)}},{binding:5,resource:{buffer:_}},{binding:6,resource:{buffer:h}},{binding:7,resource:{buffer:x}},{binding:8,resource:{buffer:a.buffer}},{binding:9,resource:{buffer:v}},{binding:10,resource:{buffer:y}}]}),gatherGroup:e.createBindGroup({label:`transport gather ${r}`,layout:s.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:i}},{binding:2,resource:{buffer:t(`surfaceFluxMm2PerS`)}},{binding:3,resource:{buffer:g}},{binding:4,resource:{buffer:u}},{binding:5,resource:{buffer:_}},{binding:6,resource:{buffer:h}},{binding:8,resource:{buffer:a.buffer}},{binding:9,resource:{buffer:v}},{binding:10,resource:{buffer:y}}]})}}),T=e.createBindGroup({label:`transport start`,layout:c.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:S[0].params}},{binding:3,resource:{buffer:g}},{binding:4,resource:{buffer:u}},{binding:8,resource:{buffer:a.buffer}},{binding:9,resource:{buffer:v}}]}),E=e.createBindGroup({label:`transport fill`,layout:l.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:S[0].params}},{binding:1,resource:{buffer:b}},{binding:3,resource:{buffer:g}},{binding:5,resource:{buffer:_}},{binding:7,resource:{buffer:x}},{binding:8,resource:{buffer:a.buffer}},{binding:10,resource:{buffer:y}},{binding:11,resource:{buffer:t(C)}}]});return{info:G,setParams:m,prepare(t){p[3]=t,f[7]=8;for(let t=0;t<8;t+=1)f[6]=t,e.queue.writeBuffer(S[t].params,0,d)},recordSubstep(e){e.setPipeline(c),e.setBindGroup(0,T),e.dispatchWorkgroups(a.workgroups);for(let t=0;t<8;t+=1)e.setPipeline(o),e.setBindGroup(0,S[t].snapshotGroup),e.dispatchWorkgroups(a.workgroups),e.setPipeline(s),e.setBindGroup(0,S[t].gatherGroup),e.dispatchWorkgroups(a.workgroups);e.setPipeline(l),e.setBindGroup(0,E),e.dispatchWorkgroups(a.workgroups)},destroy(){u.destroy(),h.destroy();for(let e of S)e.params.destroy()}}};function hr(e,t,n,r){let i=e.createBuffer({label:`${t} pigments`,size:N(n,r).byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),a=(t,n)=>e.queue.writeBuffer(i,0,N(t,n));return a(n,r),{buffer:i,write:a}}var gr=`// Pigment settling out of the surface water and flowing water lifting it
// again, one exchange. The model is in its twin, settleLift.twin.ts.
// Pigment k of cell c is at c * pigmentCount + k.

struct Params {
  nx: u32,
  ny: u32,
  dtS: f32,
  pigmentCount: u32,
  dryDepthMm: f32,
  setKept: f32,                // exp(-dtS / gumReleaseTimeS)
  surfaceLayerCapacityMm: f32, // water that wets the top layer of fibres
  viscosityPaS: f32,           // dynamic
  setting: f32,                // 1 - exp(-dtS / gumSetTimeS)
  peakFilmFactor: f32,         // mm^1.5 (settleLift.twin.ts, "The film on the peaks")
  gumIntrinsicLPerG: f32,      // water/surfaceFlow, gumViscosityRatio
  gumMostGPerL: f32,
};

// Per pigment: (settling speed mm/s, staining, lift threshold Pa, lift rate /s).
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<uniform> pigments: array<vec4f, 12>; // maxPigments in pigment/palette.ts
@group(0) @binding(2) var<storage, read> surfaceWaterMm: array<f32>;
@group(0) @binding(3) var<storage, read_write> suspendedGPerM2: array<f32>;
@group(0) @binding(4) var<storage, read_write> depositedGPerM2: array<f32>; // the even deposit
@group(0) @binding(5) var<storage, read_write> pitGPerM2: array<f32>;
// The grain: each tile cell's 16 heights, ascending (grain/grain.ts).
@group(0) @binding(6) var<storage, read> grainSortedMm: array<f32>;
@group(0) @binding(7) var<storage, read> paperWaterMm: array<f32>;
// How far the gum has set the settled deposit, even and pit: 0 loose, 1 set.
@group(0) @binding(8) var<storage, read_write> depositSetFraction: array<f32>;
@group(0) @binding(9) var<storage, read> fluxMm2PerS: array<vec2f>;
// Dry paint under the live, mm: all of it, then what fills the pits (dryPaint.ts).
@group(0) @binding(10) var<storage, read> dryPaintMm: array<vec2f>;
@group(0) @binding(11) var<storage, read> vehicleGPerM2: array<f32>;
// What \`look\` finds of each cell for the passes after it.
struct Look {
  depthMm: f32,  // over the part of the cell the water has crossed
  pitShare: f32, // of what settles, the share that follows the pits
  shearPa: f32,
  under: f32,    // of the relief, the share under water; -1 on a flat grain
  runs: f32,     // of what the falling water sweeps, the share no film holds
};
@group(0) @binding(12) var<storage, read_write> looks: array<Look>;
@group(0) @binding(13) var<storage, read> wettedShare: array<f32>; // of the cell, what the water has crossed
// Of the cell's relief, the share loose even grains still lie on (settleLift.ts).
@group(0) @binding(14) var<storage, read_write> unsweptShare: array<f32>;

const grainTileCells = 128u; // grainTileCells in grain/grain.ts
const mostRateStep = 80.0; // settleLift.twin.ts

// The cell's storage below its highest point (storageBelowTopMm in
// grain/level.ts): 0 on a flat grain.
fn storageBelowTopMm(c: u32) -> f32 {
  let i = c % p.nx;
  let j = c / p.nx;
  let o = ((j % grainTileCells) * grainTileCells + (i % grainTileCells)) * 16u;
  var sum = 0.0;
  for (var k = 0u; k < 16u; k += 1u) { sum += grainSortedMm[o + k]; }
  return grainSortedMm[o + 15u] - sum / 16.0;
}

// The film falling water leaves on the peaks, as in the twin.
fn peakFilmMm(gumGPerL: f32, storageMm: f32) -> f32 {
  if (!(storageMm > 0.0)) { return 0.0; }
  let kc = p.gumIntrinsicLPerG * clamp(gumGPerL, 0.0, p.gumMostGPerL);
  return p.peakFilmFactor * sqrt((1.0 + kc * exp(0.5 * kc)) / storageMm);
}

// 1 - exp(-x), accurate for small x. In f32, exp(-x) for x near 1e-6 rounds
// within 6e-8 of 1, so 1 - exp(-x) keeps two digits; the series keeps all.
fn oneMinusExp(x: f32) -> f32 {
  if (x < 1e-3) { return x * (1.0 - x * (0.5 - x / 6.0)); }
  return 1.0 - exp(-x);
}

// The changes (Δm, ΔL) over the step, as exchangeTwoStates in the twin.
fn exchangeTwoStates(m: f32, loose: f32, s: f32, l: f32, share: f32) -> vec2f {
  let half = 0.5 * (s + l);
  if (!(half > 0.0)) { return vec2f(0.0); }
  let det = share * s * l;
  let root = sqrt(max(0.0, half * half - det));
  let l2 = -half - root;
  let l1 = det / l2;
  let d = l1 - l2;
  let e2 = exp(l2);
  var c1 = 0.0;
  if (d < 0.1) {
    c1 = e2 * (1.0 + d * (0.5 + d * (1.0 / 6.0 + d * (1.0 / 24.0 + d / 120.0))));
  } else {
    c1 = (exp(l1) - e2) / d;
  }
  var c0MinusOne = 0.0;
  if (l > 0.0) { c0MinusOne = -oneMinusExp(-l2) - l2 * c1; }
  return vec2f(
    c0MinusOne * m + c1 * (l * loose - s * m),
    c0MinusOne * loose + c1 * ((1.0 - share) * s * m - l * loose),
  );
}

// The share of a cell's relief under depthMm of water: levelMm, then
// shareUnder, in grain/level.ts. 1 on a flat grain.
fn shareUnder(o: u32, depthMm: f32) -> f32 {
  let volume = 16.0 * depthMm;
  var sum = 0.0;
  for (var k = 1u; k < 16u; k += 1u) {
    let height = grainSortedMm[o + k - 1u];
    sum += height;
    let level = (volume + sum) / f32(k);
    let next = grainSortedMm[o + k];
    if (level <= next) {
      // The k-th height is the highest under the level.
      if (level >= grainSortedMm[o + 15u]) { return 1.0; }
      if (!(next > height)) { return f32(k - 1u) / 15.0; }
      return (f32(k - 1u) + max(0.0, level - height) / (next - height)) / 15.0;
    }
  }
  return 1.0;
}

// What the water and the grain are in each cell, once a step, for the passes
// after it. Dry paint in the pits leaves less of the relief: its heights
// shrink to the share \`left\` of themselves, and water h deep over those lies
// as h / left does over the whole.
@compute @workgroup_size(8, 8)
fn look(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  var depthMm = surfaceWaterMm[c];
  let wet = depthMm > p.dryDepthMm;
  // The depth over the part the water has crossed (0 counts as all of it).
  if (wet && wettedShare[c] > 0.0) { depthMm = depthMm / wettedShare[c]; }
  let wholeMm = storageBelowTopMm(c);
  let storageMm = max(0.0, wholeMm - dryPaintMm[c].y);
  var found = Look(depthMm, 0.0, 0.0, 0.0, 1.0);
  if (!(storageMm > 0.0)) { found.under = -1.0; }
  if (wet) {
    if (storageMm > 0.0) {
      let o = ((id.y % grainTileCells) * grainTileCells + (id.x % grainTileCells)) * 16u;
      found.under = shareUnder(o, depthMm * wholeMm / storageMm);
      let gum = vehicleGPerM2[c];
      let held = depositSetFraction[c];
      let filmMm = peakFilmMm((1.0 - held * p.setKept) * gum / depthMm, storageMm);
      found.pitShare = min(storageMm / depthMm, 1.0 - min(1.0, filmMm / depthMm));
      found.runs = 1.0 - min(1.0, peakFilmMm((1.0 - held) * gum / storageMm, storageMm) / storageMm);
    }
    var east = 0.0;
    var south = 0.0;
    var west = 0.0;
    var north = 0.0;
    if (id.x + 1u < p.nx) { east = fluxMm2PerS[c].x; }
    if (id.y + 1u < p.ny) { south = fluxMm2PerS[c].y; }
    if (id.x > 0u) { west = fluxMm2PerS[c - 1u].x; }
    if (id.y > 0u) { north = fluxMm2PerS[c - p.nx].y; }
    let q = length(vec2f((east + west) / 2.0, (south + north) / 2.0));
    found.shearPa = 3.0 * p.viscosityPaS * q / (depthMm * depthMm);
  }
  looks[c] = found;
}

// The falling water sweeps the loose grains it uncovers into the pits:
// sweepStep in the twin.
@compute @workgroup_size(8, 8)
fn sweep(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  let before = unsweptShare[c];
  let depthMm = looks[c].depthMm;
  let under = looks[c].under;
  if (under < 0.0 || (under == 0.0 && before == 0.0)) { return; }
  if (under == 1.0) {
    // What lands this step, evenly, over what lies there.
    let evenly = 1.0 - looks[c].pitShare;
    var lies = 0.0;
    var lands = 0.0;
    for (var k = 0u; k < p.pigmentCount; k += 1u) {
      let i = c * p.pigmentCount + k;
      let s = min(mostRateStep, pigments[k].x * p.dtS / depthMm);
      lies += depositedGPerM2[i];
      lands += suspendedGPerM2[i] * oneMinusExp(s) * evenly;
    }
    if (lands > 0.0) { unsweptShare[c] = (before * lies + lands) / (lies + lands); }
    return;
  }
  if (!(under < before)) { return; }
  unsweptShare[c] = under;
  let loose = 1.0 - depositSetFraction[c];
  let runs = looks[c].runs; // the film on the peaks holds the rest
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    let mass = depositedGPerM2[i];
    if (!(mass > 0.0)) { continue; }
    let u = loose * runs * (1.0 - pigments[k].y);
    let swept = u * (before - under) / ((1.0 - u) + u * before);
    // What the even deposit really lost after rounding (palette.ts).
    let left = mass * (1.0 - swept);
    depositedGPerM2[i] = left;
    pitGPerM2[i] = pitGPerM2[i] + (mass - left);
  }
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  let depthMm = looks[c].depthMm;
  let wet = surfaceWaterMm[c] > p.dryDepthMm;
  // The share of what settles that follows the pits, S / h, and the shear.
  let pitShare = looks[c].pitShare;
  let shearPa = looks[c].shearPa;
  // The gum's release over the step, then the set share it holds.
  var b = depositSetFraction[c];
  if (wet) { b = b * p.setKept; }
  var before = 0.0; // the settled deposit, every pigment, even and pit
  var after = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    let mass = suspendedGPerM2[i];
    let even = depositedGPerM2[i];
    let settled = even + pitGPerM2[i];
    before += settled;
    let lifts = wet && shearPa > pigments[k].z && even > 0.0;
    if (mass <= 0.0 && !lifts) {
      after += settled;
      continue;
    }
    let setPart = b * even;
    let loose = even - setPart;
    var s = mostRateStep;
    if (depthMm > 0.0) { s = min(mostRateStep, pigments[k].x * p.dtS / depthMm); }
    var l = 0.0;
    if (lifts) { l = min(mostRateStep, pigments[k].w * p.dtS); }
    let change = exchangeTwoStates(mass, loose, s, l, pitShare);
    // Move what the sources really lost after rounding (palette.ts). The
    // pits gain p of what settled; without lifting that is p of what the
    // water lost, exactly as rounded.
    let left = max(0.0, mass + change.x);
    var toPit = 0.0;
    if (pitShare > 0.0) {
      if (l == 0.0) {
        toPit = pitShare * (mass - left);
      } else {
        toPit = min(mass - left + loose, max(0.0, -(change.x + change.y)));
      }
    }
    suspendedGPerM2[i] = left;
    let evenNow = (mass + even) - left - toPit;
    depositedGPerM2[i] = evenNow;
    let pitNow = pitGPerM2[i] + toPit;
    pitGPerM2[i] = pitNow;
    after += evenNow + pitNow;
  }
  // The set mass stays: b of what had settled, over what has now.
  var nextB = 0.0;
  if (after > 0.0) { nextB = min(1.0, b * before / after); }
  depositSetFraction[c] = nextB;
}

// The gum sets where the surface is dry. After main, in a pass of its own:
// main binds the 8 storage buffers a stage gets.
@compute @workgroup_size(8, 8)
fn setGum(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  if (surfaceWaterMm[c] > p.dryDepthMm) { return; }
  var settled = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    settled += depositedGPerM2[i] + pitGPerM2[i];
  }
  if (!(settled > 0.0)) { return; }
  let b = depositSetFraction[c];
  let dry = 1.0 - clamp(paperWaterMm[c] / p.surfaceLayerCapacityMm, 0.0, 1.0);
  depositSetFraction[c] = b + p.setting * max(0.0, dry - b);
}
`,_r=async(e,t,n,r,i)=>{let[a,s,c,l]=await Vt(e,gr,`settleLift`,[`look`,`sweep`,`main`,`setGum`]),u=new ArrayBuffer(48),d=new Uint32Array(u),f=new Float32Array(u);d[0]=n.nx,d[1]=n.ny,d[3]=A;let p=Bt(e,`settleLift params`,48),m=hr(e,`settleLift`,r,i.pigments),{gumReleaseTimeS:h,gumSetTimeS:g}=i.pigments,_=(e,t)=>{({gumReleaseTimeS:h,gumSetTimeS:g}=t.pigments),f[4]=e.dryDepthMm,f[6]=pe(de(e)),f[7]=M(e),f[9]=z(e,t.pigments),f[10]=ke,f[11]=490,m.write(e,t.pigments)};_(r,i);let v=e.createBuffer({label:`settleLift looks`,size:n.nx*n.ny*20,usage:GPUBufferUsage.STORAGE}),y=e.createBindGroup({label:`settleLift look`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:p}},{binding:2,resource:{buffer:t(`surfaceWaterMm`)}},{binding:6,resource:{buffer:t(o)}},{binding:8,resource:{buffer:t(P)}},{binding:9,resource:{buffer:t(`surfaceFluxMm2PerS`)}},{binding:10,resource:{buffer:t(E)}},{binding:11,resource:{buffer:t(B)}},{binding:12,resource:{buffer:v}},{binding:13,resource:{buffer:t(C)}}]}),b=e.createBindGroup({label:`settleLift sweep`,layout:s.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:p}},{binding:1,resource:{buffer:m.buffer}},{binding:3,resource:{buffer:t(`suspendedPigmentGPerM2`)}},{binding:4,resource:{buffer:t(`depositedPigmentGPerM2`)}},{binding:5,resource:{buffer:t(`pitPigmentGPerM2`)}},{binding:8,resource:{buffer:t(P)}},{binding:12,resource:{buffer:v}},{binding:14,resource:{buffer:t(I)}}]}),x=e.createBindGroup({label:`settleLift`,layout:c.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:p}},{binding:1,resource:{buffer:m.buffer}},{binding:2,resource:{buffer:t(`surfaceWaterMm`)}},{binding:3,resource:{buffer:t(`suspendedPigmentGPerM2`)}},{binding:4,resource:{buffer:t(`depositedPigmentGPerM2`)}},{binding:5,resource:{buffer:t(`pitPigmentGPerM2`)}},{binding:8,resource:{buffer:t(P)}},{binding:12,resource:{buffer:v}}]}),S=e.createBindGroup({label:`settleLift setGum`,layout:l.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:p}},{binding:2,resource:{buffer:t(`surfaceWaterMm`)}},{binding:4,resource:{buffer:t(`depositedPigmentGPerM2`)}},{binding:5,resource:{buffer:t(`pitPigmentGPerM2`)}},{binding:7,resource:{buffer:t(`paperWaterMm`)}},{binding:8,resource:{buffer:t(P)}}]});return{info:R,prepare(t){f[2]=t,f[5]=Math.exp(-t/h),f[8]=-Math.expm1(-t/g),e.queue.writeBuffer(p,0,u)},setParams:_,recordSubstep(e){e.setPipeline(a),e.setBindGroup(0,y),Ht(e,n),e.setPipeline(s),e.setBindGroup(0,b),Ht(e,n),e.setPipeline(c),e.setBindGroup(0,x),Ht(e,n),e.setPipeline(l),e.setBindGroup(0,S),Ht(e,n)},destroy(){p.destroy(),v.destroy(),m.buffer.destroy()}}},vr=`// Pigment carried into the paper with the water that soaks in. The model is
// in its twin, soak.twin.ts. Pigment k of cell c is at c * pigmentCount + k.

struct Params {
  cellCount: u32,
  pigmentCount: u32,
  poreBlockMm: f32, // dry paint that leaves 1/e of the pores open
};

// Per pigment: (settling speed mm/s, staining, lift threshold Pa, lift rate /s).
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<uniform> pigments: array<vec4f, 12>; // maxPigments in pigment/palette.ts
@group(0) @binding(2) var<storage, read> surfaceWaterMm: array<f32>;
@group(0) @binding(3) var<storage, read> absorbedMm: array<f32>;
@group(0) @binding(4) var<storage, read_write> suspendedGPerM2: array<f32>;
@group(0) @binding(5) var<storage, read_write> paperGPerM2: array<f32>;
@group(0) @binding(6) var<storage, read> dryPaintMm: array<vec2f>; // all of it, what fills the pits


@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x;
  if (c >= p.cellCount) { return; }
  let movedMm = absorbedMm[c];
  if (movedMm <= 0.0) { return; }
  // What has dried there keeps the stain out of the paper.
  let fraction = exp(-dryPaintMm[c].x / p.poreBlockMm) * (movedMm / (surfaceWaterMm[c] + movedMm));
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    let mass = suspendedGPerM2[i];
    let left = mass - pigments[k].y * fraction * mass;
    suspendedGPerM2[i] = left;
    paperGPerM2[i] += mass - left; // see palette.ts
  }
}
`,yr=async(e,t,n,r,i)=>{let[a]=await Vt(e,vr,`soak`),o=new ArrayBuffer(16);new Uint32Array(o).set([n.nx*n.ny,A]);let s=Bt(e,`soak params`,16),c=t=>{new Float32Array(o)[2]=t.poreBlockMm,e.queue.writeBuffer(s,0,o)};c(i.pigments);let l=hr(e,`soak`,r,i.pigments),u=e.createBindGroup({label:`soak`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:s}},{binding:1,resource:{buffer:l.buffer}},{binding:2,resource:{buffer:t(`surfaceWaterMm`)}},{binding:3,resource:{buffer:t(`absorbedMm`)}},{binding:4,resource:{buffer:t(`suspendedPigmentGPerM2`)}},{binding:5,resource:{buffer:t(`paperPigmentGPerM2`)}},{binding:6,resource:{buffer:t(E)}}]});return{info:gn,setParams(e,t){l.write(e,t.pigments),c(t.pigments)},recordSubstep(e){e.setPipeline(a),e.setBindGroup(0,u),Ut(e,n)},destroy(){s.destroy(),l.buffer.destroy()}}};function br(e){let t=e.pressurePa.reduce((e,t)=>t>0?e+1:e,0),n=e.sizeMm/e.texels;return Math.sqrt(t*n*n/Math.PI)}function xr(e,t){let n=e.motionMmPerS??e.velocityMmPerS,r=Math.hypot(n.x,n.y),i=br(e),a=r>0?{x:n.x/r,y:n.y/r}:{x:0,y:0};return{centreMm:{x:e.centreMm.x+a.x*i,y:e.centreMm.y+a.y*i},radiusMm:t}}function Sr(e,t,n,r){let i=Math.max(0,r.radiusMm),a=Math.min(e*n,Math.max(0,r.centreMm.x)),o=Math.min(t*n,Math.max(0,r.centreMm.y)),s=(e,t)=>Math.min(t-1,Math.max(0,e)),c=s(Math.floor((a-i)/n),e),l=s(Math.floor((o-i)/n),t),u=s(Math.floor((a+i)/n),e),d=s(Math.floor((o+i)/n),t);return{centreMm:{x:a,y:o},radiusMm:i,i0:c,j0:l,ni:u-c+1,nj:d-l+1}}var Cr=`// The exchange between the brush and the paper, one contact patch at a time:
// \`cover\`, the contact at every 0.125 mm texel of the block;
// \`lay\`, \`laySum\`, \`layTotal\` and \`layApply\` (where the brush moves),
// \`thickness\`, \`ask\`, \`stir\` (where it moves), \`askSum\`, \`askTotal\`,
// \`swapSum\` (where it moves), \`total\`, \`vehicle\`, \`vehicleSum\`,
// \`vehicleTotal\`, \`touch\`, \`trade\`, \`sweep\`, \`sweepSum\` and \`sweepTotal\` (where it
// moves), then \`dragPace\`, \`dragOut\` and
// \`dragApply\` once per sweep of the drag; before them all, \`drop\` where a brush lifted
// since the last step.
// The block's sums: each \`...Sum\` adds up tiles of 16 × 16 cells, each
// \`...Total\` adds up the tiles on one thread and uses the sums ("The sums").
// The tip's swap with the wet cells is summed in \`swapSum\`, settled in \`total\`
// and applied in \`vehicle\` and \`trade\`; \`dragOut\` and \`dragApply\` move the film under the
// wet contact along with the hand. Twin: exchange.twin.ts; the model, dry
// brush and smear included, is in exchange.ts.

struct Patch {
  nx: u32,
  ny: u32,
  i0: u32, // the block of cells the patch can reach
  j0: u32,
  ni: u32,
  nj: u32,
  texels: u32,
  slot: u32, // which patch of this step: its pressure starts at slot * 3072, the places across the head 1024 on, along it 2048 on
  centreXMm: f32,
  centreYMm: f32,
  cosA: f32,
  sinA: f32,
  sizeMm: f32,
  cellMm: f32,
  fullContactPa: f32,
  capacityMm3: f32, // the most the brush holds as it is pressed now
  contactRadiusMm: f32,
  meniscusScaleMm: f32, // γ / p_e
  wipeFactor: f32, // 1.34 Ca^(2/3): the wiped film per mm of meniscus
  drainMmPerPa: f32, // the bundle's conductance times the contact time 2R / U: film per Pa of drive
  headPa: f32, // ρ g H: the weight of the water in the hairs, pushing it out
  texelsPerSide: u32, // the contact's texels along a cell's side (grain/grain.ts)
  viscosityExponent: f32, // the paint is exp(this × its paint fraction) thicker than water
  pigmentCount: u32,
  reachComplianceMmPerPa: f32, // how far the hairs follow the grain down per Pa
  grainPlateauMm: f32, // the grain's highest point: the reach is measured down from it
  dryDepthMm: f32, // at or under it no water stands: nothing stirs
  stirTravel: f32, // travel / stirLengthMm: a contact c stirs up 1 - exp(-c × this) of the loose deposit
  gumReleased: f32, // 1 - exp(-(U / stirSpeedMmPerS) dt / gumReleaseTimeS)
  entryPa: f32, // p_e: the bundle pulls p_e (s^(-1/λ) - 1) at saturation s
  stepMmPerPa: f32, // the conductance times the patch's share of the step; 0: no bound
  laidCapMm: f32, // the thickest film it leaves: it stands under the contact as deep as the ridge its width holds pinned
  // The vehicle each pigment's paint brings per gram of pigment, pigment k
  // at [k / 4][k % 4] (vehiclePerPigment, paint.ts).
  vehiclePerPigment: array<vec4f, 3>, // maxPigments / 4 (pigment/palette.ts), as the two below
  tipShare: f32, // f_t: the share of the brush's water in its tip
  swapLog: f32, // (travel / 2R) ln(1 - φ): a contact c swaps 1 - exp(c × this) of a wet cell's water with the tip's
  tipKept: f32, // exp(-k_b dt): what is left of the tip's difference after the belly mixes
  dragSweeps: u32, // the sweeps the drag takes over this patch (dragSweeps, exchange.twin.ts)
  dragAlongX: f32, // cells the hand moves a sweep, in x (|sweepXMm| / cellMm / sweeps)
  dragAlongY: f32, // and in y
  bristleDragShare: f32, // s: the share of the hand's speed the bristles drag the film's top at
  dragPlaces: u32, // the places along its part of the path a sweep reads the contact at
  rideWaterMm: f32, // f √(k μ_w U 2R / P̄): the ride for water; √ its thickness in the film higher for paint
  exponentInv: f32, // -1/λ: the retention curve's exponent
  sweepXMm: f32, // how far the contact moved over its time, to where it is now
  sweepYMm: f32,
  sweepSamples: u32, // the places along that path a cell reads it at
  washPaPerMm: f32, // ρ g per mm: the wash's own pressure, ρ g h
  pitSuctionPa: f32, // γ A k²: what holds water in the grain's pits
  abradeShare: f32, // κ U dt / ℓ: the abrasion's rate over this patch
  // τ_k / μ_f per pigment: the contact pressure at which the tips' shear
  // meets the grain's hold, pigment k at [k / 4][k % 4].
  abrasionPa: array<vec4f, 3>,
  sweepTravel: f32, // travel / 2R: under a contact c the front sweeps 1 - exp(-c × this) of the water over the gap's into the bead
  beadRearCapMm: f32, // l_c / √2: the widest the bead's rear meniscus gets
  beadTensionPaMm: f32, // γ in Pa mm: over the bead's radius, its pressure
  tubeVehicleGPerL: f32, // the gum in a litre of tube paint (paint.ts)
  // The tube paint a gram of each pigment makes, L (tubeLitresPerG,
  // paint.ts), pigment k at [k / 4][k % 4].
  tubeLitresPerG: array<vec4f, 3>,
  // The bands of a head that has come apart (patch.ts, PatchBands).
  bandCount: u32, // 0: the whole head touches
  bandEdge: f32,
  bandOpening: f32,
  dragSide: u32, // the points across a cell the drag reads the contact at
  // Three a band: (left, right, left from, right from), (left gap, right
  // gap, left point, right point), (the share of the film, -, -, -).
  bands: array<vec4f, 24>,
  // ρ g H of the head that fed the layer the hairs slide on: the ferrule's,
  // late as it rises (exchange.ts, "The ride").
  layerHeadPa: f32,
  coatMm: f32, // what a touch takes of a full brush (exchange.ts, "The touch")
  meanPressurePa: f32, // the whole head's: no spot reaches further by its press
  faceShare: f32, // f_f: the share of the brush's water in the hairs that lie on the paper
  wickTravel: f32, // dt / t_w: how far a full belly of water wicks into them
  wickExponent: f32, // 3 + 2/λ: how that falls as the hairs drain
  goneSaturation: f32, // where their water no longer joins them, and none wicks
  crowdedExponent: f32, // x_c: past it a film thins (paint.ts, "Thick paint")
  shearThinningIndex: f32, // n
  carryLog: f32, // (travel / 2R) ln(f): a contact c leaves exp(c × this) of what its empty hairs could carry
};

// Where a brush that lifted leaves its bead (brush/bead.ts).
struct Drop {
  nx: u32,
  i0: u32, // the block of cells the disc may reach
  j0: u32,
  ni: u32,
  nj: u32,
  pigmentCount: u32,
  centreXMm: f32,
  centreYMm: f32,
  radiusMm: f32,
  cellMm: f32,
};

@group(0) @binding(0) var<uniform> p: Patch;
@group(0) @binding(1) var<storage, read> pressurePa: array<f32>;
@group(0) @binding(2) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(3) var<storage, read_write> suspendedPigmentGPerM2: array<f32>;
// mm³, µg per pigment, the tip's difference per pigment, µg, then the
// bead's water (mm³), vehicle and pigment per pigment (µg), then the hairs'
// vehicle (µg) and the face's want of water (mm³) (load.ts).
@group(0) @binding(4) var<storage, read_write> brushLoad: array<f32>;
@group(0) @binding(5) var<storage, read_write> askMm: array<f32>; // scratch, per cell: > 0 wanted, < 0 offered
// Scratch, per texel of the block, 0.125 mm whatever the cell: the mean
// contact share over the patch's time, the most pressure, Pa, and the share
// of the film its hairs lay. At a cell's first texel, from \`ask\`, what the
// cell wants of the face's own water (mm) in the last place. Texel (a, b)
// of the block's cell k is at k * side² + b * side + a. From \`ask\` on, how
// far the hairs reach there (mm) in the place of the share.
@group(0) @binding(21) var<storage, read_write> coverAt: array<vec4f>;
// Scratch, per cell: (contact, 0 to 1; the reach in mm, positive where the
// contact is dry, negative where it is wet; the hardest the patch pressed
// it, Pa; the water standing there before the trade, mm). After \`trade\`,
// \`sweep\` keeps the water (z, mm) and vehicle (w, g/m²) it swept there.
@group(0) @binding(6) var<storage, read_write> contact: array<vec4f>;
// Scratch: the give scale, the take scale, the excess per unit of contact
// (mm), the vehicle in the water the brush lays (g/L), the tip's swap share
// (0 from a brush with no water), the film's g/L per pigment, the gap's
// water under a full contact (mm), then the bead's lay: the film its rear
// leaves h_LL (mm), mm per unit of a cell's ask, its vehicle (g/L) and its
// g/L per pigment; then, from \`askTotal\` to \`total\`, the water the brush
// gives and takes (mm³) and the pigment it drinks (µg per pigment); then what
// the swap gives the cells, from \`total\`: its vehicle (g/L) and its g/L per
// pigment; then, for the bead's trade in \`vehicleTotal\`, the hairs' face
// (mm per Pa) and film (mm) as the patch began; then, from \`askTotal\` to
// \`total\`, what the touch takes of the face's own water (mm³).
@group(0) @binding(7) var<storage, read_write> share: array<f32>;
// The grain: each tile cell's 16 heights, ascending (grain/grain.ts).
@group(0) @binding(8) var<storage, read> grainSortedMm: array<f32>;
// And the heights in place, a tile of 512 × 512 texels.
@group(0) @binding(22) var<storage, read> grainHeightMm: array<f32>;
// What dry contacts leave: the deepest reach per texel (as coverAt, by the
// sheet's cells), the share of each cell's texels it touched, and the pigment
// on that part as mass per touched area.
@group(0) @binding(23) var<storage, read_write> touchedShare: array<f32>;
@group(0) @binding(9) var<storage, read_write> touchReachMm: array<f32>;
@group(0) @binding(10) var<storage, read_write> peakPigmentGPerM2: array<f32>;
// Per pigment: (settling speed mm/s, staining, lift threshold Pa, lift rate /s).
@group(0) @binding(11) var<uniform> pigments: array<vec4f, 12>; // maxPigments in pigment/palette.ts
// What has settled: the even deposit, the pit deposit, and how far the gum
// has set them (0 loose, 1 set).
@group(0) @binding(12) var<storage, read_write> depositedGPerM2: array<f32>;
@group(0) @binding(13) var<storage, read_write> pitGPerM2: array<f32>;
@group(0) @binding(14) var<storage, read_write> depositSetFraction: array<f32>;
// Scratch for the drag, per cell: the film's pace under the bristles over
// a sweep, ū / U (from \`dragPace\`); then, from \`dragOut\`, the shares of the
// cell's water sent along x and along y, and its water (mm) and dissolved
// vehicle (g/m²) as they were.
@group(0) @binding(16) var<storage, read_write> dragged: array<f32>;
// Which of the patch's sweeps of the drag this is.
struct DragSweep { index: u32 }
@group(0) @binding(19) var<uniform> dragSweep: DragSweep;
// The paint's vehicle at each cell (pigment/transport).
@group(0) @binding(15) var<storage, read_write> vehicleGPerM2: array<f32>;
// Scratch, per cell and pigment: what a dry scrub wore onto the hairs, g/m²;
// after \`vehicle\`, at each cell's first pigment, the vehicle it lost to the
// hairs; after \`trade\`, the pigment the front swept into the bead; in the
// drag, the pigment afloat as it was before a sweep.
@group(0) @binding(17) var<storage, read_write> dustGPerM2: array<f32>;
// How much of each cell the standing water has crossed (water/surfaceFlow).
@group(0) @binding(24) var<storage, read_write> wettedShare: array<f32>;
@group(0) @binding(18) var<uniform> d: Drop;
// Scratch: the sums of tile t of the block, value v at t * mostSums + v.
@group(0) @binding(20) var<storage, read_write> tileSums: array<f32>;

const grainTileCells = 128u; // grainTileCells in grain/grain.ts
const coverTexelMm = 0.125; // grainTexelMm in grain/grain.ts

// Where a cell's 16 sorted heights start: the tile repeats over the sheet.
fn grainOffset(cell: vec2u) -> u32 {
  return ((cell.y % grainTileCells) * grainTileCells + (cell.x % grainTileCells)) * 16u;
}

// The share of the cell's heights at or above a level (shareAtOrAbove in
// grain/level.ts).
fn shareAtOrAbove(levelMm: f32, o: u32) -> f32 {
  var count = 0.0;
  for (var k = 0u; k < 16u; k += 1u) {
    if (grainSortedMm[o + k] >= levelMm) { count += 1.0; }
  }
  return count / 16.0;
}

// The water that fills the cell's grain up to a level (storageBelowLevelMm).
fn storageBelowLevelMm(levelMm: f32, o: u32) -> f32 {
  var sum = 0.0;
  for (var k = 0u; k < 16u; k += 1u) { sum += max(0.0, levelMm - grainSortedMm[o + k]); }
  return sum / 16.0;
}

// Of a deposit that lies by depth below the cell's top, the share on the
// heights at or above a level (pitShareAtOrAbove in grain/level.ts).
fn pitShareAtOrAbove(levelMm: f32, o: u32) -> f32 {
  let top = grainSortedMm[o + 15u];
  var all = 0.0;
  var reached = 0.0;
  for (var k = 0u; k < 16u; k += 1u) {
    let below = top - grainSortedMm[o + k];
    all += below;
    if (grainSortedMm[o + k] >= levelMm) { reached += below; }
  }
  if (all > 0.0) { return reached / all; }
  return 0.0;
}

// The grain's height at texel t of a cell (grainTexelIndex in grain/grain.ts).
fn heightAt(cell: vec2u, t: u32) -> f32 {
  let side = p.texelsPerSide;
  let at = (cell * side + vec2u(t % side, t / side)) & vec2u(511u);
  return grainHeightMm[at.y * 512u + at.x];
}

fn texel(a: i32, b: i32) -> f32 {
  let n = i32(p.texels);
  if (a < 0 || b < 0 || a >= n || b >= n) { return 0.0; }
  return pressurePa[p.slot * 3072u + u32(b * n + a)];
}

// Where a texel lies across the head (x) and along it (y); past the outer
// texels, as theirs.
fn placeAt(a: i32, b: i32) -> vec2f {
  let n = i32(p.texels);
  let at = p.slot * 3072u + 1024u + u32(clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1));
  return vec2f(pressurePa[at], pressurePa[at + 1024u]);
}

// How far a strand stands off a parting at s along the head.
fn gapAt(s: f32, parting: f32, gap: f32, point: f32) -> f32 {
  let past = s - parting;
  if (!(past > 0.0)) { return 0.0; }
  let t = past / (1.0 - parting);
  return gap * min(1.0, past / p.bandOpening) + point * (t * t);
}

// What it presses a distance in from an edge that stands off by \`gap\`.
fn inFrom(distance: f32, gap: f32) -> f32 {
  if (gap == 0.0) { return 1.0; }
  let e = min(1.0, distance / min(abs(gap), p.bandEdge));
  return (e * e) * (3.0 - 2.0 * e);
}

// The strand at a place on the head: how much of its pressure it presses (x)
// and the share of the film it lays (y) (strandAt in patch.ts).
fn strandAt(place: vec2f) -> vec2f {
  let v = clamp(place.x, -1.0, 1.0);
  var strand = vec2f(0.0, 1.0);
  for (var k = 0u; k < p.bandCount; k += 1u) {
    let ends = p.bands[3u * k];
    let gaps = p.bands[3u * k + 1u];
    let leftGap = gapAt(place.y, ends.z, gaps.x, gaps.z);
    let rightGap = gapAt(place.y, ends.w, gaps.y, gaps.w);
    let fromLeft = v - (ends.x + leftGap);
    let fromRight = (ends.y - rightGap) - v;
    if (fromLeft < 0.0 || fromRight < 0.0) { continue; }
    let here = min(inFrom(fromLeft, leftGap), inFrom(fromRight, rightGap));
    if (here > strand.x) { strand = vec2f(here, p.bands[3u * k + 2u].x); }
  }
  return strand;
}

// The patch's pressure at a point of the sheet, interpolated between texels.
fn pressureAt(atMm: vec2f) -> f32 {
  return contactAt(atMm).x;
}

// And with it the share of the film the hairs there lay (y).
fn contactAt(atMm: vec2f) -> vec2f {
  let dx = atMm.x - p.centreXMm;
  let dy = atMm.y - p.centreYMm;
  let localX = p.cosA * dx + p.sinA * dy;
  let localY = p.cosA * dy - p.sinA * dx;
  let n = f32(p.texels);
  let perMm = n / p.sizeMm;
  let tx = localX * perMm + n / 2.0 - 0.5;
  let ty = localY * perMm + n / 2.0 - 0.5;
  let a0 = i32(floor(tx));
  let b0 = i32(floor(ty));
  let wx = tx - floor(tx);
  let wy = ty - floor(ty);
  let top = texel(a0, b0) * (1.0 - wx) + texel(a0 + 1, b0) * wx;
  let bottom = texel(a0, b0 + 1) * (1.0 - wx) + texel(a0 + 1, b0 + 1) * wx;
  let pressure = top * (1.0 - wy) + bottom * wy;
  if (p.bandCount == 0u || !(pressure > 0.0)) { return vec2f(pressure, 1.0); }
  let over = placeAt(a0, b0) * (1.0 - wx) + placeAt(a0 + 1, b0) * wx;
  let below = placeAt(a0, b0 + 1) * (1.0 - wx) + placeAt(a0 + 1, b0 + 1) * wx;
  let strand = strandAt(over * (1.0 - wy) + below * wy);
  return vec2f(pressure * strand.x, strand.y);
}

// What the moving contact gives a point over the patch's time: its mean
// contact share, the most pressure and the share of the film the hairs lay
// that pressed it so, read at the middles of the sweep's equal parts
// (sweptContactAt in patch.ts).
fn sweptContact(atMm: vec2f) -> vec3f {
  let n = p.sweepSamples;
  let sweep = vec2f(p.sweepXMm, p.sweepYMm);
  var sum = 0.0;
  var most = 0.0;
  var film = 1.0;
  for (var m = 0u; m < n; m += 1u) {
    let back = 1.0 - (f32(m) + 0.5) / f32(n);
    let here = contactAt(atMm + back * sweep);
    sum += min(1.0, here.x / p.fullContactPa);
    if (here.x > most) {
      most = here.x;
      film = here.y;
    }
  }
  return vec3f(sum / f32(n), most, film);
}

// What the brush does at this patch, from how full it is and how thick its
// paint is (exchange.ts): the film it lays where it passes (what the bundle
// drains while the contact stands over a spot, up to the ridge's cap), the
// most the bundle drains into a spot in this patch (negative: no bound), the film a
// thirsty brush leaves of a wash (the wiped one), the drink's pressure
// before the wash's (its pull less its head) and the drink per Pa of it.
struct Films {
  laid: f32,
  step: f32,
  left: f32,
  drinkPa: f32,
  drinkMmPerPa: f32,
  meniscusMm: f32, // the tip's outer meniscus
  saturation: f32,
  ride: f32, // the part of the laid film that comes at once, as the hairs pass
  coat: f32, // what a spot takes of the coat on the hairs, by contact
  gives: f32, // what a dry spot is given in all: the film, or the touch if more
  thickness: f32, // the hairs' paint over water
};

// The water in the hairs that lie on the paper, mm³: their share less what
// they want (exchange.ts, "The touch").
fn faceWaterMm3() -> f32 {
  return max(0.0, p.faceShare * brushLoad[0] - brushLoad[4u + 3u * p.pigmentCount]);
}

// How deep into the grain a press reaches: no further than the head's mean
// takes it.
fn pressedMm(pressurePa: f32) -> f32 {
  return min(pressurePa, p.meanPressurePa) * p.reachComplianceMmPerPa;
}

// A liquid's gum against the tube's for its pigments (paint.ts,
// paintFractionOf), g/L; and how much thicker than water a fraction is.
fn gumOf(tubeLitres: f32, activeMicroG: f32) -> f32 {
  if (tubeLitres > 0.0 && activeMicroG > 0.0) { return activeMicroG / tubeLitres; }
  return p.tubeVehicleGPerL;
}

// The paint's thickness in a film drawn fast, as its log (paint.ts, "Thick
// paint").
fn filmExponent(exponent: f32) -> f32 {
  if (exponent > p.crowdedExponent) { return p.crowdedExponent + p.shearThinningIndex * (exponent - p.crowdedExponent); }
  return exponent;
}

fn thicknessOf(fraction: f32) -> f32 {
  return exp(p.viscosityExponent * fraction);
}

fn films() -> Films {
  let waterMm3 = brushLoad[0];
  var saturation = 0.0;
  if (waterMm3 > 0.0) { saturation = waterMm3 / p.capacityMm3; }
  var overEntry = 0.0; // the pull over p_e: s^(-1/λ) - 1
  if (saturation < 1.0 && saturation > 0.0) {
    overEntry = pow(saturation, p.exponentInv) - 1.0;
  }
  let pullPa = p.entryPa * overEntry;
  let drivePa = p.headPa - pullPa;
  if (!(waterMm3 > 0.0)) { return Films(0.0, -1.0, 0.0, -drivePa, 0.0, p.contactRadiusMm, saturation, 0.0, 0.0, 0.0, 1.0); }
  // The paint's thickness: the hairs' gum against the tube's for their
  // pigments (paint.ts, paintFractionOf).
  var tubeLitres = 0.0;
  var activeMicroG = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    tubeLitres += brushLoad[1u + k] * p.tubeLitresPerG[k / 4u][k % 4u];
    activeMicroG += brushLoad[1u + k] * p.vehiclePerPigment[k / 4u][k % 4u];
  }
  let gumGPerL = gumOf(tubeLitres, activeMicroG);
  let exponent = p.viscosityExponent * min(1.0, brushLoad[3u + 3u * p.pigmentCount] / waterMm3 / gumGPerL);
  let thickness = exp(exponent);
  let drive = max(0.0, drivePa);
  // The ride (exchange.ts): the layer the hairs slide on, √thickness times
  // the water's, as fed as the drive keeps it.
  let rideMm = p.rideWaterMm * exp(filmExponent(exponent) * 0.5);
  var fed = 0.0;
  if (p.layerHeadPa > 0.0) { fed = min(1.0, max(0.0, p.layerHeadPa - pullPa) / p.layerHeadPa); }
  let rideLeft = min(p.laidCapMm, fed * rideMm);
  let drained = p.drainMmPerPa * drive / thickness;
  let laid = max(min(p.laidCapMm, drained), rideLeft);
  var step = -1.0;
  if (p.stepMmPerPa > 0.0) { step = p.stepMmPerPa * drive / thickness; }
  var meniscusMm = p.contactRadiusMm;
  if (saturation < 1.0) {
    meniscusMm = min(p.contactRadiusMm, p.meniscusScaleMm / overEntry);
  }
  // The touch: a share of the coat on the hairs, from how full the face is of
  // its share of the capacity. A wash keeps at least that much.
  let coat = p.coatMm * min(1.0, faceWaterMm3() / (p.faceShare * p.capacityMm3));
  let left = max(coat, p.wipeFactor * exp(filmExponent(exponent) * (2.0 / 3.0)) * meniscusMm);
  return Films(laid, step, left, -drivePa, p.stepMmPerPa / thickness, meniscusMm, saturation, rideLeft, coat, max(laid, coat), thickness);
}

// The trade with the bead (exchange.ts, "The trade"): into the hairs
// (negative: into the bead), mm³, for hairs holding w and a bead of v. The
// rate K (pull - ρgH - γ/r_b) 2R r_b over the patch's time, no further than
// the root where that pressure meets zero; an empty brush goes to the root.
// No infinities: the GPU may compile without them (fast maths), so the
// saturation and the radius stop at 1e-6.
fn pullAt(w: f32) -> f32 { // w > 0
  let s = max(w / p.capacityMm3, 1e-6);
  if (s >= 1.0) { return 0.0; }
  return p.entryPa * (pow(s, p.exponentInv) - 1.0);
}

fn beadRadiusOf(v: f32) -> f32 {
  return sqrt(2.0 * v / (3.14159265 * (2.0 * p.contactRadiusMm)));
}

// What crosses goes at its own thickness: the bead's into the hairs
// (inPerPa), the hairs' out into the bead (outPerPa).
fn beadTrade(w: f32, v: f32, inPerPa: f32, outPerPa: f32) -> f32 {
  let empty = !(w > 0.0);
  var rate = 0.0;
  if (!empty) {
    let drivePa = beadRadiusOf(v) * (pullAt(w) - p.headPa) + p.beadTensionPaMm;
    rate = select(outPerPa, inPerPa, drivePa > 0.0) * (2.0 * p.contactRadiusMm) * drivePa;
    if (rate == 0.0) { return 0.0; }
  }
  let drinks = empty || rate > 0.0;
  var lo = -w;
  var hi = 0.0;
  if (drinks) { lo = 0.0; hi = min(v, p.capacityMm3 - w); }
  if (!(hi > lo)) { return 0.0; }
  for (var n = 0; n < 24; n += 1) {
    let mid = (lo + hi) * 0.5;
    let drive = (pullAt(w + mid) - p.headPa) + p.beadTensionPaMm / max(beadRadiusOf(v - mid), 1e-6);
    if (drive > 0.0) { lo = mid; } else { hi = mid; }
  }
  let root = (lo + hi) * 0.5;
  if (empty) { return root; }
  if (drinks) { return min(rate, root); }
  return max(rate, root);
}

// How thick the bead's own paint is, as the exponent of its thickness over
// water's, from its gum and its pigments; 0 with none.
fn beadExponent() -> f32 {
  let bead = 1u + 2u * p.pigmentCount;
  let beadMm3 = brushLoad[bead];
  if (!(beadMm3 > 0.0)) { return 0.0; }
  var tubeLitres = 0.0;
  var activeMicroG = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let mass = brushLoad[bead + 2u + k];
    tubeLitres += mass * p.tubeLitresPerG[k / 4u][k % 4u];
    activeMicroG += mass * p.vehiclePerPigment[k / 4u][k % 4u];
  }
  return p.viscosityExponent * min(1.0, brushLoad[bead + 1u] / beadMm3 / gumOf(tubeLitres, activeMicroG));
}

// The bead as it stands: the film its rear meniscus leaves, h_LL, x /
// (1 + 2.5 x) of min(r_b, l_c / √2), x = 1.34 Ca^(2/3) of its own paint
// (beadFilmShare in exchange.ts), r_b = √(2 V_b / (π 2R)); and whether it
// is thinner than the film the hairs ride on (no longer a bead: it lays all).
struct Bead {
  leftMm: f32,
  ended: bool,
};

fn beadNow(film: f32) -> Bead {
  let beadMm3 = brushLoad[1u + 2u * p.pigmentCount];
  var radiusMm = 0.0;
  if (beadMm3 > 0.0) { radiusMm = sqrt(2.0 * beadMm3 / (3.14159265 * (2.0 * p.contactRadiusMm))); }
  let x = p.wipeFactor * exp(filmExponent(beadExponent()) * (2.0 / 3.0));
  return Bead(x / (1.0 + 2.5 * x) * min(radiusMm, p.beadRearCapMm), radiusMm < film);
}

// The sums over the block (T23): one workgroup a tile of 16 × 16 cells. Each
// thread adds up one row of its tile into rowSums, then the values' columns
// of 16 rows are shared out among the threads; a \`...Total\` adds the tiles
// up in row order. The twin (blockSums) adds in the same order, so the two
// round alike.
const tileSide = 16u;
const mostSums = 28u; // askSum's: four, and two per pigment
var<workgroup> rowSums: array<array<f32, mostSums>, tileSide>;

fn tilesAcross() -> u32 { return (p.ni + tileSide - 1u) / tileSide; }
fn tileCount() -> u32 { return tilesAcross() * ((p.nj + tileSide - 1u) / tileSide); }

// The cells of a thread's row of its tile: the first's index, and how many
// (the tile may reach past the block).
fn tileRow(tile: vec2u, row: u32) -> vec2u {
  let i = tile.x * tileSide;
  let j = tile.y * tileSide + row;
  if (j >= p.nj) { return vec2u(0u); }
  return vec2u((p.j0 + j) * p.nx + p.i0 + i, min(tileSide, p.ni - i));
}

// Once every row is in rowSums: the tile's first n values.
fn closeTile(tile: vec2u, thread: u32, n: u32) {
  workgroupBarrier();
  let at = (tile.y * tilesAcross() + tile.x) * mostSums;
  for (var v = thread; v < n; v += tileSide) {
    var sum = 0.0;
    for (var row = 0u; row < tileSide; row += 1u) { sum += rowSums[row][v]; }
    tileSums[at + v] = sum;
  }
}

// Value v over the whole block: one thread, in a \`...Total\`.
fn blockSum(v: u32) -> f32 {
  var sum = 0.0;
  for (var t = 0u; t < tileCount(); t += 1u) { sum += tileSums[t * mostSums + v]; }
  return sum;
}

// The contact at every texel of the block, one thread each. \`lay\` and \`ask\`
// read a cell's texels together (\`under\`).
@compute @workgroup_size(8, 8)
fn cover(@builtin(global_invocation_id) id: vec3u) {
  let side = p.texelsPerSide;
  let cell = id.xy / side;
  if (cell.x >= p.ni || cell.y >= p.nj) { return; }
  let within = id.xy % side;
  let texel = vec2u(p.i0, p.j0) * side + id.xy;
  let at = (cell.y * p.ni + cell.x) * side * side + within.y * side + within.x;
  coverAt[at] = vec4f(sweptContact((vec2f(texel) + 0.5) * coverTexelMm), 0.0);
}

// What the patch does to a cell, over its texels.
struct Under {
  contact: f32,  // the mean share of the patch's time hairs are on it
  covered: f32,  // the share of it the contact passes over
  crossed: f32,  // the share of it any hair that lays a film passes, however lightly
  pressurePa: f32, // the hardest the hairs press, where they pass
  left: f32, // the share of the film it leaves: each strand's, where it passes
  standing: f32, // the film standing under a wet contact, over the film it leaves
};

fn under(cell: vec2u) -> Under {
  let n = p.texelsPerSide * p.texelsPerSide;
  let first = (cell.y * p.ni + cell.x) * n;
  var contactSum = 0.0;
  var covered = 0.0;
  var crossed = 0.0;
  var pressure = 0.0;
  var left = 0.0;
  var standing = 0.0;
  for (var t = 0u; t < n; t += 1u) {
    let here = coverAt[first + t];
    if (!(here.y > 0.0)) { continue; }
    // The contact while it is there: the most of its share over the path
    // (here.x is its mean: the share of the patch's time). What stands under
    // the hairs goes by it, what comes at a rate by the mean.
    let most = min(1.0, here.y / p.fullContactPa);
    contactSum += here.x;
    covered += most;
    if (here.z > 0.0) { crossed += 1.0; }
    pressure += most * here.y;
    left += most * here.z;
    // Under a wet contact the film stands deeper than the film it leaves, as
    // the bristles drag it along: (1 + 3c) / (1 + 3c - 2cs) of it.
    let lid = 1.0 + 3.0 * most;
    standing += (most * here.z) * (lid / (lid - (2.0 * most) * p.bristleDragShare));
  }
  if (!(covered > 0.0)) { return Under(0.0, 0.0, 0.0, 0.0, 0.0, 0.0); }
  return Under(contactSum / f32(n), covered / f32(n), crossed / f32(n), pressure / covered, left / f32(n), standing / f32(n));
}

// The part of what the hairs pass over that a film this thick touches, the
// grain read in place, each strand for its share of the film, and what lies up
// to deeperMm under that. It keeps each texel's reach for \`touch\`.
fn touchedUnder(block: vec2u, filmMm: f32, deeperMm: f32) -> f32 {
  let n = p.texelsPerSide * p.texelsPerSide;
  let first = (block.y * p.ni + block.x) * n;
  let cell = vec2u(p.i0, p.j0) + block;
  var covered = 0.0;
  var sum = 0.0;
  for (var t = 0u; t < n; t += 1u) {
    let here = coverAt[first + t];
    let pressure = here.y;
    var reachMm = 0.0;
    if (pressure > 0.0) {
      let most = min(1.0, pressure / p.fullContactPa);
      covered += most;
      let pressed = pressedMm(pressure);
      let laid = here.z * filmMm;
      reachMm = (laid + pressed) + deeperMm;
      if (heightAt(cell, t) >= p.grainPlateauMm - reachMm) { sum += most * here.z; }
    }
    coverAt[first + t].x = reachMm;
  }
  if (!(covered > 0.0)) { return 0.0; }
  return sum / covered;
}

// The bead lays, before the hairs: each cell the moving contact crosses asks
// it for what brings it up to h_LL + V, V the grain's fill to the reach
// (by contact alone where the bead has ended). Recorded only where it moves.
@compute @workgroup_size(8, 8)
fn lay(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  let here = under(id.xy);
  let c = here.contact;
  let brushFilms = films();
  let bead = beadNow(brushFilms.laid);
  let pressed = pressedMm(here.pressurePa);
  let reachMm = brushFilms.gives + pressed;
  let fillMm = storageBelowLevelMm(p.grainPlateauMm - reachMm, grainOffset(cell));
  // The bead has crossed the part of the cell the contact covered.
  var want = max(0.0, here.covered * (bead.leftMm + fillMm) - surfaceWaterMm[index]);
  if (bead.ended) { want = c; }
  askMm[index] = want;
}

@compute @workgroup_size(16)
fn laySum(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) row: u32) {
  let cells = tileRow(tile.xy, row);
  var wantedMm = 0.0;
  for (var c = 0u; c < cells.y; c += 1u) { wantedMm += askMm[cells.x + c]; }
  rowSums[row][0] = wantedMm;
  closeTile(tile.xy, row, 1u);
}

// One thread scales the asks to what the bead holds and takes the laid
// share out of it.
@compute @workgroup_size(1)
fn layTotal() {
  let wantedMm = blockSum(0u);
  let count = p.pigmentCount;
  let bead = 1u + 2u * count;
  let beadMm3 = brushLoad[bead];
  let now = beadNow(films().laid);
  share[6u + count] = now.leftMm;
  share[7u + count] = 0.0;
  let wantedMm3 = wantedMm * (p.cellMm * p.cellMm);
  if (!(wantedMm3 > 0.0 && beadMm3 > 0.0)) { return; }
  var perAsk = min(1.0, beadMm3 / wantedMm3);
  if (now.ended) { perAsk = beadMm3 / wantedMm3; }
  share[7u + count] = perAsk;
  share[8u + count] = brushLoad[bead + 1u] / beadMm3;
  for (var k = 0u; k < count; k += 1u) { share[9u + count + k] = brushLoad[bead + 2u + k] / beadMm3; }
  var kept = 0.0;
  // All of it when the asks reach it: no rounding's residue.
  if (!now.ended && perAsk >= 1.0) { kept = max(0.0, 1.0 - wantedMm3 / beadMm3); }
  for (var v = bead; v < bead + 2u + count; v += 1u) { brushLoad[v] *= kept; }
}

// Each cell gets its share of the bead, with its vehicle and pigment.
@compute @workgroup_size(8, 8)
fn layApply(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let index = (p.j0 + id.y) * p.nx + p.i0 + id.x;
  let count = p.pigmentCount;
  let addedMm = askMm[index] * share[7u + count];
  if (!(addedMm > 0.0)) { return; }
  surfaceWaterMm[index] += addedMm;
  vehicleGPerM2[index] += addedMm * share[8u + count];
  for (var k = 0u; k < count; k += 1u) {
    suspendedPigmentGPerM2[index * count + k] += addedMm * share[9u + count + k];
  }
}

// Each cell's water's own thickness, from its dissolved gum (1 - b) G / h,
// for the drink that \`ask\` offers: kept in askMm, which \`ask\` then writes.
@compute @workgroup_size(8, 8)
fn thickness(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let index = (p.j0 + id.y) * p.nx + p.i0 + id.x;
  let depthMm = surfaceWaterMm[index];
  if (!(depthMm > 0.0)) { askMm[index] = 1.0; return; }
  var tubeLitres = 0.0;
  var activeMicroG = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let afloat = suspendedPigmentGPerM2[index * p.pigmentCount + k];
    tubeLitres += afloat * p.tubeLitresPerG[k / 4u][k % 4u];
    activeMicroG += afloat * p.vehiclePerPigment[k / 4u][k % 4u];
  }
  let dissolved = (1.0 - depositSetFraction[index]) * vehicleGPerM2[index];
  askMm[index] = thicknessOf(min(1.0, dissolved / depthMm / gumOf(tubeLitres, activeMicroG)));
}

// Each cell under the patch asks for the water that brings it up to the
// film, or offers a thirsty brush what it has over the film and over its
// reach. Where the contact is dry, it asks for the film on its touched part.
@compute @workgroup_size(8, 8)
fn ask(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  // The contact over the patch's time, and the hardest it pressed.
  let here = under(id.xy);
  let pressure = here.pressurePa;
  let c = here.contact;
  let brushFilms = films();
  let film = brushFilms.laid;
  let depthMm = surfaceWaterMm[index];
  let cellThickness = askMm[index]; // from \`thickness\`
  // What the hairs cross is wet from here on; the flow empties the share of
  // a cell they left no water in.
  wettedShare[index] = max(wettedShare[index], here.crossed);
  let o = grainOffset(cell);
  // Kept apart from the sum below, as the twin rounds it.
  let pressed = pressedMm(pressure);
  let reachMm = brushFilms.gives + pressed;
  let reachLevelMm = p.grainPlateauMm - reachMm;
  let fillMm = storageBelowLevelMm(reachLevelMm, o);
  let touched = touchedUnder(id.xy, brushFilms.gives, 0.0);
  // Dry or wet is for the part of the cell the hairs pass over; what it
  // asks for is spread over all of it.
  let dry = c > 0.0 && max(depthMm, touched * brushFilms.gives) < fillMm;
  // The part of them a dry contact's film covers: it runs down into the
  // shallowest pits too. The touch's coat does not.
  var covers = touched;
  if (dry && film > 0.0 && touched > 0.0) {
    let deepestMm = reachLevelMm - grainSortedMm[o];
    covers = touchedUnder(id.xy, brushFilms.gives, deepestMm * sqrt(min(1.0, touched * film / fillMm)));
  }
  // Up to the ride at once, as the hairs pass; over it no more than the
  // patch drains into the cell in its share of the step.
  // A wet one's stands deeper while the bristles drag it on, and not the part
  // that lies in the pits.
  let inPitsMm = storageBelowLevelMm(connectingLevelMm(o), o);
  var flows = 1.0;
  if (inPitsMm > 0.0) { flows = clamp(film / inPitsMm - 1.0, 0.0, 1.0); }
  var perFilm = here.standing;
  if (flows < 1.0) { perFilm = here.left + flows * (here.standing - here.left); }
  if (dry) { perFilm = here.covered * covers; }
  var wantedMm = max(0.0, perFilm * film - depthMm);
  if (brushFilms.step >= 0.0) {
    wantedMm = min(wantedMm, max(perFilm * brushFilms.ride - depthMm, select(c, c * covers, dry) * brushFilms.step));
  }
  // And what its touch takes of the coat, at once. Over what the bundle
  // drains there in all, that water is the face's own.
  let spots = here.covered * touched;
  let byTouchMm = spots * brushFilms.coat - depthMm;
  wantedMm = max(wantedMm, byTouchMm);
  var ofFaceMm = 0.0;
  if (c > 0.0) { ofFaceMm = max(0.0, byTouchMm - max(0.0, perFilm * film - depthMm)); }
  coverAt[(id.y * p.ni + id.x) * p.texelsPerSide * p.texelsPerSide].w = ofFaceMm;
  // The wash's pressure against the brush's: positive, the drink's;
  // negative, the give's. Where water already stands deeper than the
  // brush's own film would, a wet contact drains the brush into it.
  // Where the water stands over the tip's meniscus, the bundle drinks from
  // a free surface: its entry pressure joins the pull, over a ramp from r_m
  // to 2 r_m (exchange.ts, "The drink"). A full one has no room to drink,
  // but gives no more.
  var immersedPa = 0.0;
  if (brushFilms.saturation > 0.0) {
    immersedPa = p.entryPa * clamp((depthMm - brushFilms.meniscusMm) / brushFilms.meniscusMm, 0.0, 1.0);
  }
  let freePa = (brushFilms.drinkPa + depthMm * p.washPaPerMm) + immersedPa;
  // It starts at the film a full contact leaves standing, so the trailing
  // edge's thinner contact does not top up the water laid.
  let standingFullMm = brushFilms.gives * (4.0 / (4.0 - 2.0 * p.bristleDragShare));
  if (c > 0.0 && p.drainMmPerPa > 0.0 && !dry && depthMm > standingFullMm && -freePa > 0.0) {
    // From nothing over one patch's give: no step.
    wantedMm = min(c * brushFilms.drinkMmPerPa * -freePa, depthMm - standingFullMm);
  }
  var signedReachMm = 0.0;
  if (c > 0.0) { signedReachMm = select(-reachMm, reachMm, dry); }
  contact[index] = vec4f(c, signedReachMm, pressure, depthMm);
  // The drink (exchange.ts): the water over the grain's fill to the reach
  // at the drink's pressure, then for the rest of the time the pits' down to
  // the wiped film, at that less the grain's suction. An empty brush takes
  // all of both.
  let empty = !(brushLoad[0] > 0.0);
  var offeredMm = 0.0;
  if (c > 0.0 && (empty || freePa > 0.0)) {
    let freeMm = max(0.0, depthMm - max(brushFilms.left, fillMm));
    var pitsMm = 0.0;
    if (!dry) { pitsMm = max(0.0, min(depthMm, fillMm) - brushFilms.left); }
    if (empty) {
      offeredMm = freeMm + pitsMm;
    } else {
      // It crosses at the cell's own thickness.
      let cellPerPa = p.stepMmPerPa / cellThickness;
      let freeRateMm = cellPerPa * freePa;
      offeredMm = min(freeMm, freeRateMm);
      let pitPa = freePa - p.pitSuctionPa;
      if (pitsMm > 0.0 && pitPa > 0.0 && freeRateMm > freeMm) {
        let restShare = 1.0 - freeMm / freeRateMm;
        offeredMm = offeredMm + min(pitsMm, cellPerPa * pitPa * restShare);
      }
    }
    offeredMm = c * offeredMm;
  }
  // The carry (exchange.ts): what the empty hairs push through and keep.
  if (c > 0.0 && !dry) {
    let overMm = max(0.0, depthMm - max(standingFullMm, max(brushFilms.left, fillMm)));
    let room = max(0.0, 1.0 - brushFilms.saturation);
    offeredMm = max(offeredMm, room * (1.0 - exp(c * p.carryLog)) * overMm);
  }
  askMm[index] = wantedMm - offeredMm;
}

// Moving bristles on a wet contact put the loose part of the settled pigment
// back into the water, the pit deposit as far as they reach it, and loosen
// set gum where they touch. Recorded only for a patch that moves.
@compute @workgroup_size(8, 8)
fn stir(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  let c = contact[index].x;
  let reachMm = contact[index].y; // negative: a wet contact
  if (!(c > 0.0) || reachMm > 0.0) { return; }
  if (surfaceWaterMm[index] <= p.dryDepthMm) { return; }
  let setBefore = depositSetFraction[index];
  let b = setBefore - c * p.gumReleased * setBefore;
  let stirred = (1.0 - exp(-(p.stirTravel * c))) * (1.0 - b);
  let reached = pitShareAtOrAbove(p.grainPlateauMm + reachMm, grainOffset(cell));
  var before = 0.0; // the cell's settled deposit, every pigment
  var after = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let at = index * p.pigmentCount + k;
    let part = stirred * (1.0 - pigments[k].y);
    let even = depositedGPerM2[at];
    let inPits = pitGPerM2[at];
    let evenLeft = even - part * even;
    let pitLeft = inPits - part * reached * inPits;
    depositedGPerM2[at] = evenLeft;
    pitGPerM2[at] = pitLeft;
    // What the deposits really lost after rounding (pigment/palette.ts).
    suspendedPigmentGPerM2[at] += (even - evenLeft) + (inPits - pitLeft);
    before += even + inPits;
    after += evenLeft + pitLeft;
  }
  // The set mass stayed: the thinner deposit is that much more set.
  var setAfter = b;
  if (after < before) {
    setAfter = 0.0;
    if (after > 0.0) { setAfter = min(1.0, b * before / after); }
  }
  depositSetFraction[index] = setAfter;
}

// Under a moving contact the bristle tips wear the deposits they reach where
// their shear μ_f P passes a grain's hold: into the water where the contact
// is wet and water stands, onto the hairs (the dust \`askTotal\` adds to the
// load) where it is dry or no water stands.
@compute @workgroup_size(8, 8)
fn abrade(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  for (var k = 0u; k < p.pigmentCount; k += 1u) { dustGPerM2[index * p.pigmentCount + k] = 0.0; }
  let c = contact[index].x;
  let pressure = contact[index].z;
  if (!(c > 0.0) || !(pressure > 0.0)) { return; }
  let reachMm = contact[index].y;
  let o = grainOffset(cell);
  let reached = pitShareAtOrAbove(p.grainPlateauMm - abs(reachMm), o);
  let touched = touchedShare[index];
  // The even deposit's share within this reach, and the peak deposit's (it
  // lies over the touched share).
  let reaching = shareAtOrAbove(p.grainPlateauMm - abs(reachMm), o);
  var onReach = 0.0;
  if (touched > 0.0) { onReach = min(1.0, reaching / touched); }
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let excess = 1.0 - p.abrasionPa[k / 4u][k % 4u] / pressure;
    if (!(excess > 0.0)) { continue; }
    let part = min(1.0, p.abradeShare * c * (1.0 - pigments[k].y) * excess);
    let at = index * p.pigmentCount + k;
    let even = depositedGPerM2[at];
    let inPits = pitGPerM2[at];
    let onPeaks = peakPigmentGPerM2[at];
    let evenLeft = even - part * reaching * even;
    let pitLeft = inPits - part * reached * inPits;
    let peakLeft = onPeaks - part * onReach * onPeaks;
    depositedGPerM2[at] = evenLeft;
    pitGPerM2[at] = pitLeft;
    peakPigmentGPerM2[at] = peakLeft;
    // What the deposits really lost after rounding, per cell area.
    let lost = ((even - evenLeft) + (inPits - pitLeft)) + (onPeaks - peakLeft) * touched;
    // Into the water only where water stands under a wet contact.
    if (reachMm > 0.0 || !(contact[index].w > p.dryDepthMm)) { dustGPerM2[at] = lost; } else { suspendedPigmentGPerM2[at] += lost; }
  }
}

// A tile's asks (value 0), offers (1) and contact (2), then per pigment what
// the offers hold and what a dry scrub wore onto the hairs; last, what the
// touch takes of the face's own water.
@compute @workgroup_size(16)
fn askSum(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) row: u32) {
  let cells = tileRow(tile.xy, row);
  let n = p.pigmentCount;
  var wantedMm = 0.0;
  var offeredMm = 0.0;
  var contactCells = 0.0;
  var ofFaceMm = 0.0;
  let texels = p.texelsPerSide * p.texelsPerSide;
  let first = ((tile.y * tileSide + row) * p.ni + tile.x * tileSide) * texels;
  var takenG: array<f32, 12>; // maxPigments, pigment/palette.ts
  var dustG: array<f32, 12>;
  for (var c = 0u; c < cells.y; c += 1u) {
    let index = cells.x + c;
    let a = askMm[index];
    contactCells += contact[index].x;
    ofFaceMm += coverAt[first + c * texels].w;
    if (p.abradeShare > 0.0) {
      for (var k = 0u; k < n; k += 1u) { dustG[k] += dustGPerM2[index * n + k]; }
    }
    if (a > 0.0) { wantedMm += a; }
    if (a < 0.0) {
      offeredMm -= a;
      let part = -a / surfaceWaterMm[index];
      for (var k = 0u; k < n; k += 1u) { takenG[k] += suspendedPigmentGPerM2[index * n + k] * part; }
    }
  }
  rowSums[row][0] = wantedMm;
  rowSums[row][1] = offeredMm;
  rowSums[row][2] = contactCells;
  for (var k = 0u; k < n; k += 1u) {
    rowSums[row][3u + k] = takenG[k];
    rowSums[row][3u + n + k] = dustG[k];
  }
  rowSums[row][3u + 2u * n] = ofFaceMm;
  closeTile(tile.xy, row, 4u + 2u * n);
}

// The pigment in the tip, µg, of hairs holding \`mass\` of it. What the bounds
// take off one part of the hairs the other keeps.
fn tipHeld(mass: f32, difference: f32) -> f32 {
  return min(mass, max(0.0, p.tipShare * mass + difference));
}

// The tip holds between none of the pigment and all of it.
fn clampTip(difference: f32, mass: f32) -> f32 {
  return min((1.0 - p.tipShare) * mass, max(-(p.tipShare * mass), difference));
}

// The share of the tip (x) and of the belly (y) that leaves with \`given\` of
// the hairs' \`water\`, mm³: the tip's first, then what came down behind it.
fn leaving(given: f32, water: f32) -> vec2f {
  let tipMm3 = p.tipShare * water;
  let bellyMm3 = water - tipMm3;
  var part = vec2f(0.0);
  if (tipMm3 > 0.0) { part.x = min(1.0, given / tipMm3); }
  if (bellyMm3 > 0.0) { part.y = min(1.0, max(0.0, given - tipMm3) / bellyMm3); }
  return part;
}

// What of the tip has left it once x times its own water has gone through:
// 1 - e^(-x) (tipFlushed, exchange.ts).
fn tipFlushed(through: f32) -> f32 {
  if (through < 0.01) { return through * (1.0 - through * (0.5 - through * (1.0 / 6.0))); }
  return 1.0 - exp(-through);
}

// The tip's difference once hairs of \`water\` mm³, holding \`mass\` µg, drink
// \`taken\` mm³ with \`gained\` µg in it: the drink runs up through the tip. An
// empty brush fills evenly, so its difference stays.
fn drunk(mass: f32, difference: f32, water: f32, taken: f32, gained: f32) -> f32 {
  let tipMm3 = p.tipShare * water;
  if (!(tipMm3 > 0.0)) { return difference; }
  let through = taken / tipMm3;
  let gone = tipFlushed(through);
  let stronger = tipHeld(mass, difference) / tipMm3 - gained / taken;
  return difference - p.tipShare * stronger * (water * gone - taken * (1.0 - gone));
}

// One thread scales the asks and offers to what the brush holds and has room
// for.
@compute @workgroup_size(1)
fn askTotal() {
  let wantedMm = blockSum(0u);
  let offeredMm = blockSum(1u);
  let contactCells = blockSum(2u);
  let cellMm2 = p.cellMm * p.cellMm;
  let wantedMm3 = wantedMm * cellMm2;
  let offeredMm3 = offeredMm * cellMm2;
  let waterMm3 = brushLoad[0];
  var swap = 0.0;
  if (waterMm3 > 0.0) { swap = p.swapLog; }
  // What the brush holds over its capacity drains out where it touches,
  // as fast as the bundle drains: held still, at most the step's share of
  // the drainage over the contact; moving, nothing past the film.
  var excessMm3 = 0.0;
  if (contactCells > 0.0) { excessMm3 = max(0.0, waterMm3 - p.capacityMm3); }
  let brushFilms = films();
  if (p.drainMmPerPa > 0.0 && waterMm3 > 0.0) { excessMm3 = 0.0; }
  else if (brushFilms.step >= 0.0) { excessMm3 = min(excessMm3, contactCells * cellMm2 * brushFilms.step); }
  let spareMm3 = waterMm3 - excessMm3;
  var giveScale = 1.0;
  if (wantedMm3 > spareMm3) { giveScale = spareMm3 / wantedMm3; }
  let roomMm3 = max(0.0, p.capacityMm3 - waterMm3);
  var takeScale = 1.0;
  if (offeredMm3 > roomMm3) { takeScale = roomMm3 / offeredMm3; }
  let givenMm3 = wantedMm3 * giveScale + excessMm3;
  let takenMm3 = offeredMm3 * takeScale;
  share[0] = giveScale;
  share[1] = takeScale;
  share[2] = 0.0;
  if (contactCells > 0.0) { share[2] = excessMm3 / (contactCells * cellMm2); }
  share[4] = swap;
  // The gap's water: the film a full contact holds standing (\`sweep\`).
  share[5u + p.pigmentCount] = brushFilms.laid * (4.0 / (4.0 - 2.0 * p.bristleDragShare));
  let count = p.pigmentCount;
  share[9u + 2u * count] = givenMm3;
  share[10u + 2u * count] = takenMm3;
  share[14u + 4u * count] = blockSum(3u + 2u * count) * cellMm2 * giveScale;
  // What leaves with the water given: the tip's own first, then the belly's
  // that comes down behind it, so never more than the brush holds.
  let lays = leaving(givenMm3, waterMm3);
  for (var k = 0u; k < count; k += 1u) {
    let mass = brushLoad[1u + k];
    let tip = tipHeld(mass, brushLoad[1u + count + k]);
    share[5u + k] = 0.0;
    if (givenMm3 > 0.0) { share[5u + k] = (tip * lays.x + (mass - tip) * lays.y) / givenMm3; }
    share[11u + 2u * count + k] = blockSum(3u + k) * cellMm2 * takeScale;
    // The dust a dry scrub wore onto the hairs, for \`total\`: the swap's sums
    // take the place of these.
    share[12u + 3u * count + k] = blockSum(3u + count + k) * cellMm2;
  }
  // In the water the brush lays: the hairs' gum, evenly mixed.
  share[3] = 0.0;
  if (waterMm3 > 0.0) { share[3] = brushLoad[3u + 3u * count] / waterMm3; }
}

// The swap, the cells' side: the share χ = 1 - exp(c × swap) of each wet
// cell's water, after the drink, that goes through the tip, and the gum and
// pigment in it. Recorded only for a patch that moves.
@compute @workgroup_size(16)
fn swapSum(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) row: u32) {
  let cells = tileRow(tile.xy, row);
  let n = p.pigmentCount;
  let swap = share[4];
  var waterMm = 0.0;
  var gumG = 0.0;
  var inG: array<f32, 12>;
  if (swap < 0.0) {
    for (var at = 0u; at < cells.y; at += 1u) {
      let index = cells.x + at;
      let c = contact[index].x;
      if (!(c > 0.0) || contact[index].y > 0.0) { continue; }
      let a = askMm[index];
      var depthMm = surfaceWaterMm[index];
      var part = 0.0;
      if (a < 0.0) {
        let takenMm = -a * share[1];
        part = takenMm / depthMm;
        depthMm = depthMm - takenMm;
      }
      if (!(depthMm > p.dryDepthMm)) { continue; }
      let mixed = 1.0 - exp(swap * c);
      let dissolved = (1.0 - depositSetFraction[index]) * vehicleGPerM2[index];
      waterMm += mixed * depthMm;
      gumG += mixed * (dissolved - dissolved * part);
      for (var k = 0u; k < n; k += 1u) {
        let afloat = suspendedPigmentGPerM2[index * n + k];
        inG[k] += mixed * (afloat - afloat * part);
      }
    }
  }
  rowSums[row][0] = waterMm;
  rowSums[row][1] = gumG;
  for (var k = 0u; k < n; k += 1u) { rowSums[row][2u + k] = inG[k]; }
  closeTile(tile.xy, row, 2u + n);
}

// One thread settles the hairs' water and pigment.
@compute @workgroup_size(1)
fn total() {
  let cellMm2 = p.cellMm * p.cellMm;
  let count = p.pigmentCount;
  let waterMm3 = brushLoad[0];
  let givenMm3 = share[9u + 2u * count];
  let takenMm3 = share[10u + 2u * count];
  let brushFilms = films();
  let faceMm3 = faceWaterMm3();
  share[12u + 4u * count] = select(p.stepMmPerPa, brushFilms.drinkMmPerPa, waterMm3 > 0.0);
  share[13u + 4u * count] = brushFilms.laid;
  // The film leaves, the swap trades with the tip it left, then the drink
  // comes in; the tip's difference goes with them, and fades as the belly
  // mixes (exchange.twin.ts). No step can leave a negative mass.
  let lays = leaving(givenMm3, waterMm3);
  let leftMm3 = max(0.0, waterMm3 - givenMm3);
  let tipLeftMm3 = p.tipShare * leftMm3;
  var inWaterMm = 0.0;
  if (share[4] < 0.0) { inWaterMm = blockSum(0u); }
  let swapMm3 = inWaterMm * cellMm2;
  let swaps = swapMm3 > 0.0 && tipLeftMm3 > 0.0;
  var flushed = 0.0;
  var fromTip = 0.0;
  var swapVehicleGPerL = 0.0;
  if (swaps) {
    let through = swapMm3 / tipLeftMm3;
    flushed = tipFlushed(through);
    fromTip = flushed / through;
    // The gum is even through the hairs, so for it they are all the tip.
    let gumThrough = swapMm3 / leftMm3;
    let gumFromHairs = tipFlushed(gumThrough) / gumThrough;
    swapVehicleGPerL = blockSum(1u) / inWaterMm * (1.0 - gumFromHairs) + share[3] * gumFromHairs;
  } else {
    share[4] = 0.0; // no tip to swap with, or no wet cell
  }
  let fromCells = 1.0 - fromTip;
  share[11u + 3u * count] = swapVehicleGPerL;
  for (var k = 0u; k < count; k += 1u) {
    let held = brushLoad[1u + k];
    let tip = tipHeld(held, brushLoad[1u + count + k]);
    let belly = held - tip;
    var massMicroG = (tip - tip * lays.x) + (belly - belly * lays.y);
    var difference = brushLoad[1u + count + k] * (1.0 - lays.x);
    let dustMicroG = share[12u + 3u * count + k];
    share[12u + 3u * count + k] = 0.0;
    if (swaps) {
      let tipLeft = tipHeld(massMicroG, difference);
      let cellsGPerL = blockSum(2u + k) / inWaterMm;
      share[12u + 3u * count + k] = cellsGPerL * fromCells + tipLeft * flushed / swapMm3;
      // At the least, all the tip held leaves.
      let gained = flushed * (cellsGPerL * tipLeftMm3 - tipLeft);
      massMicroG += gained;
      difference += (1.0 - p.tipShare) * gained;
    }
    if (takenMm3 > 0.0) {
      let drinkMicroG = share[11u + 2u * count + k];
      difference = drunk(massMicroG, difference, leftMm3, takenMm3, drinkMicroG);
      massMicroG += drinkMicroG;
    }
    // The dust a dry scrub wore onto the hairs is on the tip's.
    massMicroG += dustMicroG;
    difference += (1.0 - p.tipShare) * dustMicroG;
    brushLoad[1u + k] = massMicroG;
    brushLoad[1u + count + k] = clampTip(difference * p.tipKept, massMicroG);
  }
  brushLoad[0] = leftMm3 + takenMm3;
  // The face's want, as a share of what it would hold (exchange.ts, "The
  // touch"). The touch takes its own water, less and less; the belly wicks
  // into it; and what runs through it, the film, the drink and the swap,
  // wets it as it goes.
  let touchMm3 = share[14u + 4u * count];
  var wants = 0.0;
  if (leftMm3 > 0.0) {
    var held = 0.0;
    if (faceMm3 > 0.0) { held = faceMm3 / (p.faceShare * waterMm3) * exp(-(touchMm3 / faceMm3)); }
    let joined = (min(1.0, brushFilms.saturation) - p.goneSaturation) / (1.0 - p.goneSaturation);
    var wick = 0.0;
    if (joined > 0.0) { wick = p.wickTravel * pow(joined, p.wickExponent) / brushFilms.thickness; }
    let ranMm3 = (max(0.0, givenMm3 - touchMm3) + takenMm3) + swapMm3;
    wants = (1.0 - held) * exp(-(wick + ranMm3 / (p.faceShare * leftMm3)));
  }
  brushLoad[4u + 3u * count] = p.faceShare * brushLoad[0] * max(0.0, wants);
}

// The trade with the bead (exchange.ts, "The trade"), once the cells' is
// settled, gum and all: the hairs feed it what they have left.
fn tradeWithBead() {
  let count = p.pigmentCount;
  let hairsVehicle = 3u + 3u * count;
  let bead = 1u + 2u * count;
  let beadMm3 = brushLoad[bead];
  let faceMmPerPa = share[12u + 4u * count];
  // Only with a bead still a bead (r_b at least the hairs' film), under a
  // contact with a width.
  if (!(beadMm3 > 0.0 && faceMmPerPa > 0.0 && p.contactRadiusMm > 0.0) || beadRadiusOf(beadMm3) < share[13u + 4u * count]) { return; }
  let hairsMm3 = brushLoad[0];
  // Into the hairs at the bead's own thickness.
  let beadThickness = exp(beadExponent());
  let traded = beadTrade(hairsMm3, beadMm3, p.stepMmPerPa / beadThickness, faceMmPerPa);
  if (traded > 0.0) {
    let part = traded / beadMm3;
    for (var k = 0u; k < count; k += 1u) {
      let m = brushLoad[bead + 2u + k] * part;
      brushLoad[bead + 2u + k] -= m;
      let before = brushLoad[1u + k];
      let mass = before + m;
      brushLoad[1u + k] = mass;
      brushLoad[1u + count + k] = clampTip(drunk(before, brushLoad[1u + count + k], hairsMm3, traded, m), mass);
    }
    let vehicleMicroG = brushLoad[bead + 1u] * part;
    brushLoad[bead + 1u] -= vehicleMicroG;
    brushLoad[hairsVehicle] += vehicleMicroG;
  } else if (traded < 0.0) {
    // The tip's own first, then the belly's, and their gum, evenly mixed.
    let fed = leaving(-traded, hairsMm3);
    for (var k = 0u; k < count; k += 1u) {
      let held = brushLoad[1u + k];
      let tip = tipHeld(held, brushLoad[1u + count + k]);
      let belly = held - tip;
      let fromTip = tip * fed.x;
      let fromBelly = belly * fed.y;
      let mass = (tip - fromTip) + (belly - fromBelly);
      brushLoad[1u + k] = mass;
      brushLoad[bead + 2u + k] += fromTip + fromBelly;
      brushLoad[1u + count + k] = clampTip(brushLoad[1u + count + k] * (1.0 - fed.x), mass);
    }
    let vehicleMicroG = brushLoad[hairsVehicle] * min(1.0, -traded / hairsMm3);
    brushLoad[bead + 1u] += vehicleMicroG;
    brushLoad[hairsVehicle] -= vehicleMicroG;
  }
  brushLoad[0] = max(0.0, hairsMm3 + traded);
  // The face's want stays the same share of it; a drink wets it.
  if (hairsMm3 > 0.0) {
    let want = 4u + 3u * count;
    brushLoad[want] = brushLoad[want] / hairsMm3 * brushLoad[0] * exp(-(max(0.0, traded) / (p.faceShare * hairsMm3)));
  }
  brushLoad[bead] = max(0.0, beadMm3 - traded);
}

// The paint's vehicle goes the way the water does: a thirsty brush takes the
// dissolved share with the water it drinks, and the water the brush gives
// brings the hairs'. Before \`trade\`, which changes the cell's water. What
// the cell lost goes in scratch for \`vehicleTotal\`.
@compute @workgroup_size(8, 8)
fn vehicle(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let index = (p.j0 + id.y) * p.nx + p.i0 + id.x;
  let a = askMm[index];
  let before = vehicleGPerM2[index];
  var amount = before;
  var depthMm = surfaceWaterMm[index];
  if (a < 0.0) {
    let takenMm = -a * share[1];
    if (amount > 0.0) {
      let part = takenMm / depthMm;
      amount -= (1.0 - depositSetFraction[index]) * amount * part;
    }
    depthMm = depthMm - takenMm;
  }
  // The swap: its mix of gum in, the cell's dissolved share out.
  let c = contact[index].x;
  if (share[4] < 0.0 && c > 0.0 && !(contact[index].y > 0.0) && depthMm > p.dryDepthMm) {
    amount += (1.0 - exp(share[4] * c)) * (depthMm * share[11u + 3u * p.pigmentCount] - (1.0 - depositSetFraction[index]) * amount);
  }
  let givenMm = max(0.0, a) * share[0] + contact[index].x * share[2];
  if (givenMm > 0.0) { amount += givenMm * share[3]; }
  vehicleGPerM2[index] = amount;
  dustGPerM2[index * p.pigmentCount] = before - amount;
}

@compute @workgroup_size(16)
fn vehicleSum(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) row: u32) {
  let cells = tileRow(tile.xy, row);
  var tradedG = 0.0;
  for (var c = 0u; c < cells.y; c += 1u) { tradedG += dustGPerM2[(cells.x + c) * p.pigmentCount]; }
  rowSums[row][0] = tradedG;
  closeTile(tile.xy, row, 1u);
}

// One thread adds what the cells lost of their vehicle to the hairs, then
// trades with the bead.
@compute @workgroup_size(1)
fn vehicleTotal() {
  let tradedG = blockSum(0u);
  let v = 3u + 3u * p.pigmentCount;
  brushLoad[v] = max(0.0, brushLoad[v] + tradedG * (p.cellMm * p.cellMm));
  tradeWithBead();
}

// Where a dry film goes, the reach grows and touches more of the cell. The
// older deposit is spread over the newly touched part too, so the cell's mass
// (density × touched share) is kept; \`trade\` adds the film's.
@compute @workgroup_size(8, 8)
fn touch(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  if (!(contact[index].y > 0.0 && max(0.0, askMm[index]) * share[0] > 0.0)) { return; }
  let n = p.texelsPerSide * p.texelsPerSide;
  let first = (id.y * p.ni + id.x) * n;
  var count = 0u;
  for (var t = 0u; t < n; t += 1u) {
    let reachMm = max(touchReachMm[index * n + t], coverAt[first + t].x);
    touchReachMm[index * n + t] = reachMm;
    if (reachMm > 0.0 && heightAt(cell, t) >= p.grainPlateauMm - reachMm) { count += 1u; }
  }
  let before = touchedShare[index];
  let after = f32(max(count, 1u)) / f32(n);
  touchedShare[index] = after;
  if (after == before) { return; }
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let at = index * p.pigmentCount + k;
    peakPigmentGPerM2[at] = peakPigmentGPerM2[at] * before / after;
  }
}

// Each cell gives up or gets its share, with the pigment that travels in it:
// the water's own going to the brush, the brush's coming from it. A dry
// contact's film leaves its pigment on the touched part: the peak deposit.
@compute @workgroup_size(8, 8)
fn trade(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  let a = askMm[index];
  if (a < 0.0) {
    let takenMm = -a * share[1];
    let part = takenMm / surfaceWaterMm[index];
    for (var k = 0u; k < p.pigmentCount; k += 1u) {
      let at = index * p.pigmentCount + k;
      suspendedPigmentGPerM2[at] -= suspendedPigmentGPerM2[at] * part;
    }
    surfaceWaterMm[index] -= takenMm;
  }
  // The swap, on the water the cell keeps, as \`swapSum\` summed it.
  let c = contact[index].x;
  let depthMm = surfaceWaterMm[index];
  if (share[4] < 0.0 && c > 0.0 && !(contact[index].y > 0.0) && depthMm > p.dryDepthMm) {
    let mixed = 1.0 - exp(share[4] * c);
    for (var k = 0u; k < p.pigmentCount; k += 1u) {
      let at = index * p.pigmentCount + k;
      suspendedPigmentGPerM2[at] += mixed * (depthMm * share[12u + 3u * p.pigmentCount + k] - suspendedPigmentGPerM2[at]);
    }
  }
  let film = max(0.0, a) * share[0];
  let excessMm = contact[index].x * share[2];
  let givenMm = film + excessMm;
  if (!(givenMm > 0.0)) { return; }
  surfaceWaterMm[index] += givenMm;
  let reachMm = contact[index].y;
  let afloatMm = select(givenMm, excessMm, reachMm > 0.0);
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    suspendedPigmentGPerM2[index * p.pigmentCount + k] += afloatMm * share[5u + k];
  }
  if (!(reachMm > 0.0 && film > 0.0)) { return; }
  // On the part it touched, which \`touch\` has counted.
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    peakPigmentGPerM2[index * p.pigmentCount + k] += film * share[5u + k] / touchedShare[index];
  }
}

// Of each wet cell's water over the gap's (the film a full contact holds
// standing) and over the grain's fill to the reach, the front sweeps the
// share the contact crosses into the bead, with what floats in it and the
// dissolved vehicle. What each cell lost goes in scratch for \`sweepTotal\`:
// the water in contact.z, the vehicle in contact.w, the pigment in
// dustGPerM2.
@compute @workgroup_size(8, 8)
fn sweep(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.ni || id.y >= p.nj) { return; }
  let cell = vec2u(p.i0 + id.x, p.j0 + id.y);
  let index = cell.y * p.nx + cell.x;
  contact[index].z = 0.0;
  contact[index].w = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) { dustGPerM2[index * p.pigmentCount + k] = 0.0; }
  let c = contact[index].x;
  let reachMm = contact[index].y; // negative: a wet contact
  if (!(c > 0.0) || reachMm > 0.0) { return; }
  let depthMm = surfaceWaterMm[index];
  let fillMm = storageBelowLevelMm(p.grainPlateauMm + reachMm, grainOffset(cell));
  let gapMm = share[5u + p.pigmentCount];
  // What passes under the front: the bead's rear film over the fill, or the
  // gap's, whichever is more.
  let overMm = depthMm - max(gapMm, share[6u + p.pigmentCount] + fillMm);
  if (!(overMm > 0.0)) { return; }
  let takenMm = (1.0 - exp(-(p.sweepTravel * c))) * overMm;
  let part = takenMm / depthMm;
  let leftMm = depthMm - takenMm;
  surfaceWaterMm[index] = leftMm;
  contact[index].z = depthMm - leftMm; // what the cell really lost
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let at = index * p.pigmentCount + k;
    let afloat = suspendedPigmentGPerM2[at];
    let kept = afloat - afloat * part;
    suspendedPigmentGPerM2[at] = kept;
    dustGPerM2[at] = afloat - kept;
  }
  let amount = vehicleGPerM2[index];
  let keptVehicle = amount - (1.0 - depositSetFraction[index]) * amount * part;
  vehicleGPerM2[index] = keptVehicle;
  contact[index].w = amount - keptVehicle;
}

// A tile's water (value 0) and vehicle (1) that went into the bead, then its
// pigment. \`sweep\` left zeros where it swept nothing.
@compute @workgroup_size(16)
fn sweepSum(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_index) row: u32) {
  let cells = tileRow(tile.xy, row);
  let n = p.pigmentCount;
  var waterMm = 0.0;
  var vehicleG = 0.0;
  var pigmentG: array<f32, 12>;
  for (var c = 0u; c < cells.y; c += 1u) {
    let index = cells.x + c;
    waterMm += contact[index].z;
    vehicleG += contact[index].w;
    for (var k = 0u; k < n; k += 1u) { pigmentG[k] += dustGPerM2[index * n + k]; }
  }
  rowSums[row][0] = waterMm;
  rowSums[row][1] = vehicleG;
  for (var k = 0u; k < n; k += 1u) { rowSums[row][2u + k] = pigmentG[k]; }
  closeTile(tile.xy, row, 2u + n);
}

// One thread adds what the cells lost to the bead.
@compute @workgroup_size(1)
fn sweepTotal() {
  let cellMm2 = p.cellMm * p.cellMm;
  let bead = 1u + 2u * p.pigmentCount;
  for (var v = 0u; v < 2u + p.pigmentCount; v += 1u) { brushLoad[bead + v] += blockSum(v) * cellMm2; }
}

// A brush that lifted leaves its bead: onto the cells whose centres lie
// within the disc (the one under its centre if none), evenly by area, with
// its vehicle and pigment; the bead is then empty. Once a stroke: one
// thread.
fn inDrop(i: u32, j: u32) -> bool {
  let dx = (f32(i) + 0.5) * d.cellMm - d.centreXMm;
  let dy = (f32(j) + 0.5) * d.cellMm - d.centreYMm;
  return dx * dx + dy * dy <= d.radiusMm * d.radiusMm;
}

@compute @workgroup_size(1)
fn drop() {
  var cells = 0u;
  for (var j = d.j0; j < d.j0 + d.nj; j += 1u) {
    for (var i = d.i0; i < d.i0 + d.ni; i += 1u) {
      if (inDrop(i, j)) { cells += 1u; }
    }
  }
  let ci = min(d.i0 + d.ni - 1u, max(d.i0, u32(max(0.0, floor(d.centreXMm / d.cellMm)))));
  let cj = min(d.j0 + d.nj - 1u, max(d.j0, u32(max(0.0, floor(d.centreYMm / d.cellMm)))));
  let count = d.pigmentCount;
  let bead = 1u + 2u * count;
  let areaMm2 = d.cellMm * d.cellMm * f32(max(1u, cells));
  let waterMm = brushLoad[bead] / areaMm2;
  let vehicleG = brushLoad[bead + 1u] / areaMm2;
  for (var j = d.j0; j < d.j0 + d.nj; j += 1u) {
    for (var i = d.i0; i < d.i0 + d.ni; i += 1u) {
      if (cells > 0u) {
        if (!inDrop(i, j)) { continue; }
      } else if (i != ci || j != cj) { continue; }
      let index = j * d.nx + i;
      surfaceWaterMm[index] += waterMm;
      wettedShare[index] = 1.0;
      vehicleGPerM2[index] += vehicleG;
      for (var k = 0u; k < count; k += 1u) {
        suspendedPigmentGPerM2[index * count + k] += brushLoad[bead + 2u + k] / areaMm2;
      }
    }
  }
  for (var v = bead; v < bead + 2u + count; v += 1u) { brushLoad[v] = 0.0; }
}

// The level of a cell's water, and what of it can flow: the water over the
// connecting level, the mean of the 8th and 9th heights (levelMm and
// flowingDepthMm in grain/level.ts, as water/surfaceFlow has them).
fn levelMm(waterMm: f32, o: u32) -> f32 {
  if (waterMm <= 0.0) { return grainSortedMm[o]; }
  let volume = 16.0 * waterMm;
  var sum = 0.0;
  for (var k = 1u; k < 16u; k += 1u) {
    sum += grainSortedMm[o + k - 1u];
    let level = (volume + sum) / f32(k);
    if (level <= grainSortedMm[o + k]) { return level; }
  }
  sum += grainSortedMm[o + 15u];
  return (volume + sum) / 16.0;
}

fn connectingLevelMm(o: u32) -> f32 {
  return (grainSortedMm[o + 7u] + grainSortedMm[o + 8u]) * 0.5;
}

fn flowingDepthMm(level: f32, o: u32) -> f32 {
  let connecting = connectingLevelMm(o);
  if (level <= connecting) { return 0.0; }
  var wet = 8.0;
  var sum = 0.0;
  for (var k = 8u; k < 16u; k += 1u) {
    let height = grainSortedMm[o + k];
    if (height >= level) { break; }
    wet += 1.0;
    sum += height;
  }
  return max(0.0, (wet * level - 8.0 * connecting - sum) / 16.0);
}

// The drag's cell for a thread: the patch's block and a cell round it, which
// the water can reach. False past the sheet.
fn dragCell(id: vec3u, cell: ptr<function, vec2i>) -> bool {
  let at = vec2i(i32(p.i0 + id.x) - 1, i32(p.j0 + id.y) - 1);
  *cell = at;
  return id.x < p.ni + 2u && id.y < p.nj + 2u && at.x >= 0 && at.y >= 0 && at.x < i32(p.nx) && at.y < i32(p.ny);
}

// The drag, one sweep (exchange.ts, "The drag"). First the film's pace under
// the bristles at each cell of the block and round it, ū / U = 2 c s /
// (1 + 3c): its mean over this sweep's part of the contact's path, under a
// wet contact; none elsewhere.
@compute @workgroup_size(8, 8)
fn dragPace(@builtin(global_invocation_id) id: vec3u) {
  var at: vec2i;
  if (!dragCell(id, &at)) { return; }
  let cell = vec2u(at);
  let index = cell.y * p.nx + cell.x;
  var pace = 0.0;
  let inBlock = cell.x >= p.i0 && cell.y >= p.j0 && cell.x < p.i0 + p.ni && cell.y < p.j0 + p.nj;
  if (inBlock && contact[index].x > 0.0 && !(contact[index].y > 0.0)) {
    let sweep = vec2f(p.sweepXMm, p.sweepYMm);
    let points = p.dragSide * p.dragSide;
    for (var m = 0u; m < p.dragPlaces; m += 1u) {
      let back = 1.0 - (f32(dragSweep.index) + (f32(m) + 0.5) / f32(p.dragPlaces)) / f32(p.dragSweeps);
      for (var k = 0u; k < points; k += 1u) {
        let within = (vec2f(f32(k % p.dragSide), f32(k / p.dragSide)) + 0.5) / f32(p.dragSide);
        let atMm = (vec2f(cell) + within) * p.cellMm;
        let c = min(1.0, pressureAt(atMm + back * sweep) / p.fullContactPa);
        pace += ((2.0 * c) * p.bristleDragShare) / (1.0 + 3.0 * c);
      }
    }
    pace = pace / f32(p.dragPlaces * points);
  }
  dragged[5u * index] = pace;
}

// Then each wet cell with a pace says what share of its water it sends to
// its wet neighbours downwind, along x and along y; and every cell of the
// block and round it keeps its water, dissolved vehicle and pigment afloat
// as they are, for \`dragApply\`.
@compute @workgroup_size(8, 8)
fn dragOut(@builtin(global_invocation_id) id: vec3u) {
  var at: vec2i;
  if (!dragCell(id, &at)) { return; }
  let cell = vec2u(at);
  let index = cell.y * p.nx + cell.x;
  let depthMm = surfaceWaterMm[index];
  let pace = dragged[5u * index];
  dragged[5u * index + 1u] = 0.0;
  dragged[5u * index + 2u] = 0.0;
  dragged[5u * index + 3u] = depthMm;
  dragged[5u * index + 4u] = (1.0 - depositSetFraction[index]) * vehicleGPerM2[index];
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    dustGPerM2[index * p.pigmentCount + k] = suspendedPigmentGPerM2[index * p.pigmentCount + k];
  }
  if (!(pace > 0.0) || !(depthMm > p.dryDepthMm)) { return; }
  let o = grainOffset(cell);
  let flowing = flowingDepthMm(levelMm(depthMm, o), o);
  if (!(flowing > 0.0)) { return; }
  // ū over U, times the share of the cell's water that flows.
  let moving = pace * (flowing / depthMm);
  // Downwind neighbours that are wet take it; dry paper does not.
  let ti = at.x + select(-1, 1, p.sweepXMm > 0.0);
  let tj = at.y + select(-1, 1, p.sweepYMm > 0.0);
  var sx = 0.0;
  var sy = 0.0;
  if (p.dragAlongX > 0.0 && ti >= 0 && ti < i32(p.nx)) {
    if (surfaceWaterMm[cell.y * p.nx + u32(ti)] > p.dryDepthMm) { sx = moving * p.dragAlongX; }
  }
  if (p.dragAlongY > 0.0 && tj >= 0 && tj < i32(p.ny)) {
    if (surfaceWaterMm[u32(tj) * p.nx + cell.x] > p.dryDepthMm) { sy = moving * p.dragAlongY; }
  }
  let total = sx + sy;
  var scale = 1.0;
  if (total > 1.0) { scale = 1.0 / total; }
  dragged[5u * index + 1u] = sx * scale;
  dragged[5u * index + 2u] = sy * scale;
}

// What a cell keeps of \`own\` and gets from its upwind neighbours.
fn gathered(own: f32, out: f32, fromX: f32, inX: f32, fromY: f32, inY: f32) -> f32 {
  return ((own - own * out) + fromX * inX) + fromY * inY;
}

// Each cell gives up the shares it sends and gathers its upwind neighbours',
// all from the state \`dragOut\` kept.
@compute @workgroup_size(8, 8)
fn dragApply(@builtin(global_invocation_id) id: vec3u) {
  var at: vec2i;
  if (!dragCell(id, &at)) { return; }
  let cell = vec2u(at);
  let index = cell.y * p.nx + cell.x;
  // The upwind cells, if they are in the block or round it.
  let fi = at.x - select(-1, 1, p.sweepXMm > 0.0);
  let fj = at.y - select(-1, 1, p.sweepYMm > 0.0);
  let lowI = i32(p.i0) - 1;
  let lowJ = i32(p.j0) - 1;
  let hasX = fi >= max(0, lowI) && fi < min(i32(p.nx), i32(p.i0 + p.ni) + 1);
  let hasY = fj >= max(0, lowJ) && fj < min(i32(p.ny), i32(p.j0 + p.nj) + 1);
  var bx = index;
  var by = index;
  var inX = 0.0;
  var inY = 0.0;
  if (hasX) { bx = cell.y * p.nx + u32(fi); inX = dragged[5u * bx + 1u]; }
  if (hasY) { by = u32(fj) * p.nx + cell.x; inY = dragged[5u * by + 2u]; }
  // No more than it has: the two shares of a cell sent whole can round to
  // over 1, and left it less than no water.
  let out = min(1.0, dragged[5u * index + 1u] + dragged[5u * index + 2u]);
  if (!(out > 0.0 || inX > 0.0 || inY > 0.0)) { return; }
  surfaceWaterMm[index] = gathered(dragged[5u * index + 3u], out, dragged[5u * bx + 3u], inX, dragged[5u * by + 3u], inY);
  // The dissolved vehicle moves; what the dried gum holds stays.
  let dissolved = dragged[5u * index + 4u];
  vehicleGPerM2[index] = (vehicleGPerM2[index] - dissolved) + gathered(dissolved, out, dragged[5u * bx + 4u], inX, dragged[5u * by + 4u], inY);
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    suspendedPigmentGPerM2[index * p.pigmentCount + k] = gathered(
      dustGPerM2[index * p.pigmentCount + k], out,
      dustGPerM2[bx * p.pigmentCount + k], inX,
      dustGPerM2[by * p.pigmentCount + k], inY);
  }
}
`,wr=`// A brush that does not deplete (core/api.ts, brush.depletes): \`keep\` copies
// its load before a step's patches, and \`restore\` puts the hairs back to it
// after each: water, pigment, the tip's difference and the gum, evenly wet.
// The bead, outside the hairs, stays as the paper left it. Twin: keepHairs in
// load.ts.

@group(0) @binding(0) var<storage, read_write> kept: array<f32>; // as load.ts lays a load out
@group(0) @binding(1) var<storage, read_write> brushLoad: array<f32>;

@compute @workgroup_size(1)
fn keep() {
  for (var v = 0u; v < arrayLength(&kept); v += 1u) { kept[v] = brushLoad[v]; }
}

@compute @workgroup_size(1)
fn restore() {
  let values = arrayLength(&kept); // 5 + 3 K for K pigments
  let bead = 1u + 2u * ((values - 5u) / 3u);
  for (var v = 0u; v < bead; v += 1u) { brushLoad[v] = kept[v]; }
  brushLoad[values - 2u] = kept[values - 2u];
  brushLoad[values - 1u] = 0.0; // evenly wet: it never runs down
}
`,Tr=16,Er=1024,Dr=1024,Or=3*Dr,kr=async(e,t,n,i,s)=>{let c=i,l=s.brush,u=s.pigments,[d,f,p,m,h,g,_,v,y,x,S,w,T,E,D,O,ee,te,k,ne,j,M,re,ie,N]=await Vt(e,Cr,`brushExchange`,[`ask`,`stir`,`abrade`,`total`,`vehicle`,`trade`,`sweep`,`sweepTotal`,`dragPace`,`dragOut`,`dragApply`,`drop`,`lay`,`layTotal`,`layApply`,`vehicleTotal`,`thickness`,`laySum`,`askSum`,`askTotal`,`swapSum`,`vehicleSum`,`sweepSum`,`cover`,`touch`]),F=hr(e,`brushExchange`,c,u),I=new ArrayBuffer(16*Er),L=e.createBuffer({label:`brushExchange patches`,size:I.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),R=e.createBuffer({label:`brushExchange pressure`,size:16*Or*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),z=zt(e,`brushExchange ask`,n),V=zt(e,`brushExchange contact`,n,4),H=zt(e,`brushExchange dust`,n,A),U=zt(e,`brushExchange dragged`,n,5),W=e.createBuffer({label:`brushExchange drag sweep`,size:2048,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});for(let t=0;t<8;t+=1)e.queue.writeBuffer(W,t*256,new Uint32Array([t]));let G=r(n.cellMm),ae=t=>e.createBuffer({label:`brushExchange cover`,size:t*16,usage:GPUBufferUsage.STORAGE}),oe=65536,K=ae(oe),q=e.createBuffer({label:`brushExchange share`,size:(15+4*A)*4,usage:GPUBufferUsage.STORAGE}),se=e.createBuffer({label:`brushExchange tile sums`,size:Math.ceil(n.nx/Tr)*Math.ceil(n.ny/Tr)*28*4,usage:GPUBufferUsage.STORAGE}),J={1:R,2:t(`surfaceWaterMm`),3:t(`suspendedPigmentGPerM2`),4:t(je),5:z,6:V,7:q,8:t(o),9:t(Xe),10:t(Qe),11:F.buffer,12:t(`depositedPigmentGPerM2`),13:t(`pitPigmentGPerM2`),14:t(P),15:t(B),16:U,17:H,20:se,21:K,22:t(a),23:t(Ze),24:t(C)},Y=new ArrayBuffer(48),ce=e.createBuffer({label:`brushExchange drop`,size:Y.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),le=e.createBindGroup({label:`brushExchange drop`,layout:w.getBindGroupLayout(0),entries:[{binding:18,resource:{buffer:ce}},...[2,3,4,15,24].map(e=>({binding:e,resource:{buffer:J[e]}}))]}),X=null,[ue,de]=await Vt(e,wr,`brush keep`,[`keep`,`restore`]),fe=e.createBuffer({label:`brush keep`,size:Me(A)*4,usage:GPUBufferUsage.STORAGE}),pe=[ue,de].map(t=>e.createBindGroup({label:`brush keep`,layout:t.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:fe}},{binding:1,resource:{buffer:J[4]}}]})),me=!0,Z=(t,n)=>Array.from({length:16},(r,i)=>e.createBindGroup({label:`brushExchange slot ${i}`,layout:t.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:L,offset:i*Er,size:Er}},...n.map(e=>({binding:e,resource:{buffer:J[e]}}))]})),Q=Z(ee,[2,3,5,14,15]),ge=Z(f,[2,3,6,8,11,12,13,14]),_e=Z(p,[3,6,8,10,11,12,13,17,23]),ve=Z(ne,[4,7,20]),ye=Z(j,[2,3,5,6,7,14,15,20]),be=Z(m,[4,7,20]),xe=Z(h,[2,5,6,7,14,15,17]),Se=Z(M,[17,20]),Ce=Z(O,[4,7,20]),we=Z(g,[2,3,5,6,7,10,23]),Te=()=>({cover:Z(ie,[1,21]),lay:Z(T,[2,4,5,8,21]),ask:Z(d,[2,4,5,6,8,21,22,24]),touch:Z(N,[5,6,7,9,10,21,22,23]),askSum:Z(k,[2,3,5,6,17,20,21])}),Ee=Te(),De=Z(te,[5,20]),Oe=Z(E,[4,7,20]),ke=Z(D,[2,3,5,7,15]),Ae=Z(_,[2,3,6,7,8,14,15,17]),Ne=Z(re,[6,17,20]),Pe=Z(v,[4,20]),Fe=Array.from({length:16},(t,n)=>Array.from({length:8},(t,r)=>e.createBindGroup({label:`brushExchange slot ${n} sweep ${r}`,layout:y.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:L,offset:n*Er,size:Er}},{binding:19,resource:{buffer:W,offset:r*256,size:4}},...[1,6,16].map(e=>({binding:e,resource:{buffer:J[e]}}))]}))),Ie=Z(x,[2,3,8,14,15,16,17]),Le=Z(S,[2,3,15,16,17]),Re=[],ze=[],Be=[],Ve=[],He=[];return{info:$e,prepare(t,r){Re=r.patches.slice(0,16);let i=e=>et(e,t,Re.length),a=e=>tt(e,t,Re.length);ze=Re.map(e=>rt(a(e),l)>0),Be=Re.map(e=>dt(a(e),e.contactRadiusMm,l)<0),Ve=Re.map(e=>ct(a(e),e.contactRadiusMm)>0),He=Re.map(e=>_t(e.sweepXMm,e.sweepYMm,n.cellMm));let o=Re.reduce((e,t)=>Math.max(e,t.ni*t.nj),0);if(o*G**2>oe&&(oe=o*G**2,K.destroy(),K=ae(oe),J[21]=K,Ee=Te()),me=r.depletes??!0,X=r.beadDrop?Sr(n.nx,n.ny,n.cellMm,r.beadDrop):null){let t=new Uint32Array(Y),r=new Float32Array(Y);t.set([n.nx,X.i0,X.j0,X.ni,X.nj,A]),r.set([X.centreMm.x,X.centreMm.y,X.radiusMm,n.cellMm],6),e.queue.writeBuffer(ce,0,Y)}let s=Re.length>0?b(c,n.cellMm):0,d=Ue(u.pigments),f=Ge(u.pigments),p=ot(u,l),m=Math.fround,h=m(Dt(c,l));Re.forEach((t,r)=>{let o=i(t),g=a(t),_=new Uint32Array(I,r*Er,Er/4),v=new Float32Array(I,r*Er,Er/4);v.set(d,32),_.set([n.nx,n.ny,t.i0,t.j0,t.ni,t.nj,t.texels,r]),v.set([t.centreXMm,t.centreYMm,t.cosA,t.sinA,t.sizeMm,n.cellMm,l.fullContactPa,t.capacityMl*he,t.contactRadiusMm,St(c,l),Ct(t.speedMmPerS,c),m(h*m(Ot(t.contactRadiusMm,t.speedMmPerS))),Tt(t.headMm,c),0,l.viscosityExponent],8),_[21]=G,_[23]=A,v[24]=l.reachComplianceMmPerPa,v[25]=s,v[26]=c.dryDepthMm,v[27]=rt(g,l),v[28]=st(g,l,u),v[29]=l.brushEntryPressurePa,v[30]=m(h*m(o)),v[31]=At(t.contactRadiusMm,c,l),v[44]=l.tipWaterShare,v[45]=dt(g,t.contactRadiusMm,l),v[46]=mt(o,l);let y=He[r],b=m(n.cellMm);_[47]=y,v[48]=y>0?m(m(Math.abs(m(t.sweepXMm))/b)/y):0,v[49]=y>0?m(m(Math.abs(m(t.sweepYMm))/b)/y):0,v[50]=l.bristleDragShare,_[51]=vt(t.sweepSamples,y),_[91]=yt(t,n.cellMm),v[52]=Mt(t.contactRadiusMm,t.meanPressurePa,t.speedMmPerS,c,l),v[53]=-1/l.bundlePoreSizeIndex,v[54]=t.sweepXMm,v[55]=t.sweepYMm,_[56]=t.sweepSamples,v[57]=Tt(1,c),v[58]=wt(c),v[59]=at(g,l),v.set(p,60),v[73]=ut(c),v[74]=lt(c),v[75]=490,v.set(f,76),v[72]=ct(g,t.contactRadiusMm),e.queue.writeBuffer(R,r*Or*4,t.pressurePa),v[188]=Tt(t.layerHeadMm,c),v[189]=ft(l),v[190]=t.meanPressurePa,v[191]=l.faceWaterShare,v[192]=o/l.waterWickS,v[193]=pt(l),v[194]=l.cohesionGoneSaturation,v[195]=m(l.viscosityExponent)*m(l.crowdedPaintFraction),v[196]=l.shearThinningIndex,v[197]=nt(g,t.contactRadiusMm,l);let x=t.bands;_[88]=x?.bands.length??0,x&&(v[89]=x.edge,v[90]=x.opening,x.bands.forEach((e,t)=>v.set([e.left,e.right,e.leftFrom,e.rightFrom,e.leftGap,e.rightGap,e.leftPoint,e.rightPoint,e.film],92+12*t)),e.queue.writeBuffer(R,(r*Or+Dr)*4,x.across),e.queue.writeBuffer(R,(r*Or+2*Dr)*4,x.along))}),Re.length>0&&e.queue.writeBuffer(L,0,I,0,Re.length*Er)},recordSubstep(e){X&&(e.setPipeline(w),e.setBindGroup(0,le),e.dispatchWorkgroups(1));let t=(t,n)=>{e.setPipeline(t),e.setBindGroup(0,n),e.dispatchWorkgroups(1)};!me&&Re.length>0&&t(ue,pe[0]),Re.forEach((n,r)=>{let i=Math.ceil(n.ni/8),a=Math.ceil(n.nj/8),o=Math.ceil(n.ni/Tr),s=Math.ceil(n.nj/Tr);e.setPipeline(ie),e.setBindGroup(0,Ee.cover[r]),e.dispatchWorkgroups(Math.ceil(n.ni*G/8),Math.ceil(n.nj*G/8)),Ve[r]&&(e.setPipeline(T),e.setBindGroup(0,Ee.lay[r]),e.dispatchWorkgroups(i,a),e.setPipeline(te),e.setBindGroup(0,De[r]),e.dispatchWorkgroups(o,s),e.setPipeline(E),e.setBindGroup(0,Oe[r]),e.dispatchWorkgroups(1),e.setPipeline(D),e.setBindGroup(0,ke[r]),e.dispatchWorkgroups(i,a)),e.setPipeline(ee),e.setBindGroup(0,Q[r]),e.dispatchWorkgroups(i,a),e.setPipeline(d),e.setBindGroup(0,Ee.ask[r]),e.dispatchWorkgroups(i,a),ze[r]&&(e.setPipeline(f),e.setBindGroup(0,ge[r]),e.dispatchWorkgroups(i,a),e.setPipeline(p),e.setBindGroup(0,_e[r]),e.dispatchWorkgroups(i,a)),e.setPipeline(k),e.setBindGroup(0,Ee.askSum[r]),e.dispatchWorkgroups(o,s),e.setPipeline(ne),e.setBindGroup(0,ve[r]),e.dispatchWorkgroups(1),Be[r]&&(e.setPipeline(j),e.setBindGroup(0,ye[r]),e.dispatchWorkgroups(o,s)),e.setPipeline(m),e.setBindGroup(0,be[r]),e.dispatchWorkgroups(1),e.setPipeline(h),e.setBindGroup(0,xe[r]),e.dispatchWorkgroups(i,a),e.setPipeline(M),e.setBindGroup(0,Se[r]),e.dispatchWorkgroups(o,s),e.setPipeline(O),e.setBindGroup(0,Ce[r]),e.dispatchWorkgroups(1),e.setPipeline(N),e.setBindGroup(0,Ee.touch[r]),e.dispatchWorkgroups(i,a),e.setPipeline(g),e.setBindGroup(0,we[r]),e.dispatchWorkgroups(i,a),Ve[r]&&(e.setPipeline(_),e.setBindGroup(0,Ae[r]),e.dispatchWorkgroups(i,a),e.setPipeline(re),e.setBindGroup(0,Ne[r]),e.dispatchWorkgroups(o,s),e.setPipeline(v),e.setBindGroup(0,Pe[r]),e.dispatchWorkgroups(1));let c=Math.ceil((n.ni+2)/8),l=Math.ceil((n.nj+2)/8);for(let t=0;t<He[r];t+=1)e.setPipeline(y),e.setBindGroup(0,Fe[r][t]),e.dispatchWorkgroups(c,l),e.setPipeline(x),e.setBindGroup(0,Ie[r]),e.dispatchWorkgroups(c,l),e.setPipeline(S),e.setBindGroup(0,Le[r]),e.dispatchWorkgroups(c,l);me||t(de,pe[1])})},setParams(e,t){c=e,l=t.brush,u=t.pigments,F.write(e,u)},destroy(){L.destroy(),ce.destroy(),fe.destroy(),R.destroy(),K.destroy(),z.destroy(),V.destroy(),H.destroy(),U.destroy(),W.destroy(),q.destroy(),se.destroy(),F.buffer.destroy()}}},Ar=`// The swirl (swirl.ts): the brush trades its liquid with the pool under its
// head and fills up from it. One thread over the swirl's block, twice: the
// pool's sum, then each cell's change, the brush taking what the cells lost.
// Twin: swirl.twin.ts, the same order of operations.

struct Swirl {
  nx: u32,
  i0: u32,
  j0: u32,
  ni: u32,
  nj: u32,
  pigmentCount: u32,
  cellMm: f32,
  centreXMm: f32,
  centreYMm: f32,
  radiusMm: f32,
  exchanged: f32,   // f
  capacityMm3: f32,
  dryDepthMm: f32,
  wickedPerSwirl: f32, // swirlS / waterWickS: one swirl's s² for water (swirl.ts)
  viscosityExponent: f32, // the mix is exp(this × its paint fraction) thicker
  // The vehicle per gram of each pigment (paint.ts), pigment k at [k / 4][k % 4].
  vehiclePerPigment: array<vec4f, 3>, // maxPigments / 4 (pigment/palette.ts)
  tubeVehicleGPerL: f32, // the gum in a litre of tube paint
  // The tube paint a gram of each pigment makes, L (paint.ts), as above.
  tubeLitresPerG: array<vec4f, 3>,
  coatWaterMm3: f32, // the coat the head carries out of water (coat.ts)
  coatCapMm3: f32, // the most a drop on the head holds
  crowdedExponent: f32, // x_c: past it a film thins (paint.ts, "Thick paint")
  shearThinningIndex: f32, // n
};

@group(0) @binding(0) var<uniform> s: Swirl;
@group(0) @binding(1) var<storage, read_write> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> suspendedGPerM2: array<f32>;
@group(0) @binding(3) var<storage, read_write> brushLoad: array<f32>; // as load.ts lays it out
@group(0) @binding(4) var<storage, read> depositSetFraction: array<f32>;
@group(0) @binding(5) var<storage, read_write> vehicleGPerM2: array<f32>;

fn reached(i: u32, j: u32) -> bool {
  let dx = (f32(i) + 0.5) * s.cellMm - s.centreXMm;
  let dy = (f32(j) + 0.5) * s.cellMm - s.centreYMm;
  return dx * dx + dy * dy <= s.radiusMm * s.radiusMm;
}

@compute @workgroup_size(1)
fn main() {
  let areaMm2 = s.cellMm * s.cellMm;
  let count = s.pigmentCount;
  // The pool under the head: its water, dissolved gum and pigment.
  var poolMm3 = 0.0;
  var poolGum = 0.0;
  var poolLitres = 0.0;
  var poolActive = 0.0;
  for (var j = s.j0; j < s.j0 + s.nj; j += 1u) {
    for (var i = s.i0; i < s.i0 + s.ni; i += 1u) {
      if (!reached(i, j)) { continue; }
      let c = j * s.nx + i;
      poolMm3 += surfaceWaterMm[c] * areaMm2;
      poolGum += ((1.0 - depositSetFraction[c]) * vehicleGPerM2[c]) * areaMm2;
      for (var k = 0u; k < count; k += 1u) {
        let m = suspendedGPerM2[c * count + k] * areaMm2;
        poolLitres += m * s.tubeLitresPerG[k / 4u][k % 4u];
        poolActive += m * s.vehiclePerPigment[k / 4u][k % 4u];
      }
    }
  }
  if (!(poolMm3 > s.dryDepthMm * areaMm2)) { return; }
  let f = clamp(s.exchanged, 0.0, 1.0);
  let waterMm3 = brushLoad[0];
  let givenMm3 = waterMm3 * f;
  let keptMm3 = waterMm3 - givenMm3;
  let mixedMm3 = poolMm3 + givenMm3;
  // The mix's thickness, with what the brush gave it.
  var mixLitres = poolLitres;
  var mixActive = poolActive;
  for (var k = 0u; k < count; k += 1u) {
    let m = brushLoad[1u + k] * f;
    mixLitres += m * s.tubeLitresPerG[k / 4u][k % 4u];
    mixActive += m * s.vehiclePerPigment[k / 4u][k % 4u];
  }
  let mixGum = poolGum + brushLoad[3u + 3u * count] * f;
  var gumGPerL = s.tubeVehicleGPerL;
  if (mixLitres > 0.0 && mixActive > 0.0) { gumGPerL = mixActive / mixLitres; }
  let fraction = min(1.0, mixGum / mixedMm3 / gumGPerL);
  let thicker = exp(s.viscosityExponent * fraction);
  // The coat the head carries out, over its capacity (coat.ts).
  let exponent = s.viscosityExponent * fraction;
  var drawn = exponent;
  if (exponent > s.crowdedExponent) { drawn = s.crowdedExponent + s.shearThinningIndex * (exponent - s.crowdedExponent); }
  let coatMm3 = min(s.coatCapMm3, s.coatWaterMm3 * exp(drawn * (2.0 / 3.0)));
  // Washburn: the fill's square grows by what one swirl wicks in.
  let s0 = keptMm3 / s.capacityMm3;
  let s1 = sqrt(min(1.0, s0 * s0 + s.wickedPerSwirl / thicker));
  let takenMm3 = min(max(0.0, (s1 * s.capacityMm3 + coatMm3) - keptMm3), mixedMm3);
  let g = takenMm3 / mixedMm3;
  let left = 1.0 - g;
  // The hairs take what Washburn fills them to; the coat, past it, is the
  // bead's (load.ts), laid first on the paper.
  let hairsTakenMm3 = min(takenMm3, max(0.0, s1 * s.capacityMm3 - keptMm3));
  var toBead = 0.0;
  if (takenMm3 > 0.0) { toBead = (takenMm3 - hairsTakenMm3) / takenMm3; }
  let givenPerMm3 = givenMm3 / poolMm3;
  // The vehicle the brush's water brings: its hairs'.
  let hairsVehicle = 3u + 3u * count;
  var brushVehicle = 0.0;
  if (waterMm3 > 0.0) { brushVehicle = brushLoad[hairsVehicle] / waterMm3; }
  var lostVehicle = 0.0;
  var lostMm3 = 0.0;
  var lostMicroG = array<f32, 12>();
  for (var j = s.j0; j < s.j0 + s.nj; j += 1u) {
    for (var i = s.i0; i < s.i0 + s.ni; i += 1u) {
      if (!reached(i, j)) { continue; }
      let c = j * s.nx + i;
      let depthMm = surfaceWaterMm[c];
      if (!(depthMm > 0.0)) { continue; }
      let addedMm = depthMm * givenPerMm3;
      let nextMm = (depthMm + addedMm) * left;
      surfaceWaterMm[c] = nextMm;
      lostMm3 += (depthMm - nextMm) * areaMm2;
      for (var k = 0u; k < count; k += 1u) {
        let at = c * count + k;
        let was = suspendedGPerM2[at];
        let added = ((brushLoad[1u + k] * f) / poolMm3) * depthMm;
        let next = (was + added) * left;
        suspendedGPerM2[at] = next;
        lostMicroG[k] += (was - next) * areaMm2;
      }
      // The cell's own vehicle less its set share, and all of what came in
      // the brush's water, go as the water does.
      let free = 1.0 - depositSetFraction[c];
      let v = vehicleGPerM2[c];
      let givenVehicle = addedMm * brushVehicle;
      let nextVehicle = (v + givenVehicle) - ((free * v) * g + givenVehicle * g);
      vehicleGPerM2[c] = nextVehicle;
      lostVehicle += v - nextVehicle;
    }
  }
  // The bead's share of all the brush took (the cells' net loss and what
  // the brush gave them); the hairs keep the rest.
  let bead = 1u + 2u * count;
  let beadMm3 = max(0.0, (lostMm3 + givenMm3) * toBead);
  brushLoad[0] = (waterMm3 + lostMm3) - beadMm3;
  brushLoad[bead] += beadMm3;
  for (var k = 0u; k < count; k += 1u) {
    let beadMicroG = max(0.0, (lostMicroG[k] + brushLoad[1u + k] * f) * toBead);
    brushLoad[1u + k] = (brushLoad[1u + k] + lostMicroG[k]) - beadMicroG;
    brushLoad[bead + 2u + k] += beadMicroG;
    brushLoad[1u + count + k] *= 1.0 - f;
  }
  let lostVehicleMicroG = lostVehicle * areaMm2;
  let beadVehicle = max(0.0, (lostVehicleMicroG + givenMm3 * brushVehicle) * toBead);
  brushLoad[hairsVehicle] = max(0.0, (brushLoad[hairsVehicle] + lostVehicleMicroG) - beadVehicle);
  brushLoad[bead + 1u] += beadVehicle;
  brushLoad[hairsVehicle + 1u] = 0.0; // in a pool, its face is wet
}
`,jr={surfaceFlow:lr,absorption:Rn,capillary:Bn,evaporation:Hn,airLayer:rr,transport:mr,edgeDrip:fr,settleLift:_r,soak:yr,brushExchange:kr,brushSwirl:async(e,t,n,r,i)=>{let[a]=await Vt(e,Ar,`brushSwirl`),o=new ArrayBuffer(192),s=new Uint32Array(o),c=new Float32Array(o),l=Bt(e,`brush swirl`,o.byteLength),u=r,d=i,f=e.createBindGroup({label:`brush swirl`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:l}},{binding:1,resource:{buffer:t(`surfaceWaterMm`)}},{binding:2,resource:{buffer:t(`suspendedPigmentGPerM2`)}},{binding:3,resource:{buffer:t(je)}},{binding:4,resource:{buffer:t(P)}},{binding:5,resource:{buffer:t(B)}}]}),p=!1;return{info:fn,prepare(t,r){let i=r.swirl?dn(n.nx,n.ny,n.cellMm,r.swirl):null;p=i!==null,i&&(s.set([n.nx,i.i0,i.j0,i.ni,i.nj,A]),c.set([n.cellMm,i.xMm,i.yMm,i.radiusMm,i.exchangedFraction,i.capacityMm3,u.dryDepthMm,Math.min(i.wickedPerSwirl,3e38),d.brush.viscosityExponent],6),c.set(Ue(d.pigments.pigments),16),c[28]=490,c.set(Ge(d.pigments.pigments),32),c[44]=i.coat?.waterMm3??0,c[45]=i.coat?.capMm3??0,c[46]=Math.fround(d.brush.viscosityExponent)*Math.fround(d.brush.crowdedPaintFraction),c[47]=d.brush.shearThinningIndex,e.queue.writeBuffer(l,0,o))},setParams(e,t){u=e,d=t},recordSubstep(e){p&&(e.setPipeline(a),e.setBindGroup(0,f),e.dispatchWorkgroups(1))},destroy(){l.destroy()}}}};function Mr(e,t){let n=e.perTexel?r(t)**2:1;return e.valuesPerCell*n}function Nr(e,t,n=[]){return[...t.map(t=>({name:t.name,unit:t.unit,values:e.nx*e.ny*Mr(t,e.cellMm)})),...n.map(e=>({name:e.name,unit:e.unit,values:e.values}))]}function Pr(e,t,n){let r={};for(let[e,i]of Object.entries(t)){let t=n.find(t=>t.name===e);if(!t)throw Error(`no field or resource named "${e}"`);r[e]={unit:t.unit,values:i}}return{nx:e.nx,ny:e.ny,cellMm:e.cellMm,fields:r}}function Fr(e,t,n,r=[]){if(e.nx!==t.nx||e.ny!==t.ny||Math.abs(e.cellMm-t.cellMm)>1e-9*t.cellMm)throw Error(`a snapshot of ${e.nx} × ${e.ny} cells of ${e.cellMm} mm, the sheet has ${t.nx} × ${t.ny} of ${t.cellMm} mm`);let i=[],a=[];for(let[t,o]of Object.entries(e.fields)){let e=n.find(e=>e.name===t);if(!e||r.includes(t))a.push(t);else{if(o.unit!==e.unit)throw Error(`"${t}" is in ${o.unit}, the sheet holds it in ${e.unit}`);if(o.values.length!==e.values)throw Error(`"${t}" has ${o.values.length} values, the sheet holds ${e.values}`);if(!o.values.every(Number.isFinite))throw Error(`"${t}" holds a value that is not a finite number`);i.push({name:t,values:o.values})}}return{write:i,ignored:a}}function Ir(e){let t=new Map,n=new Map,r=e=>{let r=t.get(e)?.buffer??n.get(e)?.buffer;if(!r)throw Error(`no field or resource named "${e}"`);return r},i=e=>{if(t.has(e)||n.has(e))throw Error(`"${e}" is already registered`)};return{addField(n,r){i(n.name);let a=zt(e,n.name,r,Mr(n,r.cellMm));t.set(n.name,{spec:n,grid:r,buffer:a})},addResource(t){i(t.name),n.set(t.name,{spec:t,buffer:e.createBuffer({label:t.name,size:t.values*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})})},has:e=>t.has(e)||n.has(e),buffer:r,fields:()=>[...t.values()],resources:()=>[...n.values()].map(e=>e.spec),scoped(e){let t=new Set([...e.reads,...e.writes]);return n=>{if(!t.has(n))throw Error(`solver "${e.name}" did not declare "${n}"`);return r(n)}},async readFields(){let r=[...[...t.values()].map(e=>({name:e.spec.name,buffer:e.buffer})),...[...n].map(([e,t])=>({name:e,buffer:t.buffer}))],i=e.createCommandEncoder({label:`readFields`}),a=r.map(({name:t,buffer:n})=>{let r=e.createBuffer({label:`readFields ${t}`,size:n.size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});return i.copyBufferToBuffer(n,0,r,0,n.size),r});e.queue.submit([i.finish()]);let o=await Promise.all(a.map(async e=>{await e.mapAsync(GPUMapMode.READ);let t=new Float32Array(e.getMappedRange().slice(0));return e.destroy(),t}));return Object.fromEntries(r.map((e,t)=>[e.name,o[t]]))},destroy(){for(let e of t.values())e.buffer.destroy();for(let e of n.values())e.buffer.destroy()}}}function Lr(e){return e.solver===void 0?`a "${e.role}" solver`:`"${e.solver}"`}function Rr(e,t){return e.map(e=>({name:e.name,solvers:e.solvers.filter(e=>t[e].dries)})).filter(e=>e.solvers.length>0)}function zr(e,t){let n=new Set;for(let t of e.fields){if(n.has(t.name))throw Error(`the stack lists field "${t.name}" twice`);n.add(t.name)}for(let t of e.resources??[]){if(n.has(t.name))throw Error(`the stack lists "${t.name}" twice`);n.add(t.name)}let r=new Set,i=new Set;for(let a of e.stages){if(r.has(a.name))throw Error(`the stack has two stages named "${a.name}"`);r.add(a.name);let e=new Set,o=a.solvers.map(e=>!!t[e]?.tiled);if(o.some(e=>e)&&!o.every(e=>e))throw Error(`stage "${a.name}": its solvers run on the active tiles, so all of them must (${a.solvers.filter((e,t)=>!o[t]).join(`, `)} do not)`);for(let r of a.solvers){let o=t[r];if(!o)throw Error(`stage "${a.name}": no solver named "${r}"`);if(i.has(r))throw Error(`solver "${r}" appears twice in the stack`);for(let e of[...o.reads,...o.writes])if(!n.has(e))throw Error(`stage "${a.name}": solver "${r}" uses field "${e}", which the stack does not have`);for(let n of o.needs??[]){let o=e=>[...e].some(e=>e===n.solver||n.role!==void 0&&t[e]?.role===n.role);if(n.sameStage&&!o(e))throw Error(`stage "${a.name}": solver "${r}" needs ${Lr(n)} before it in the same stage`);if(!n.sameStage&&!o(i))throw Error(`stage "${a.name}": solver "${r}" needs ${Lr(n)} earlier in the stack`)}e.add(r),i.add(r)}}}var Br=`// Active tiles (stack/tiles.gpu.ts): the sheet cut into tiles of 16 × 16
// cells. A tile is wet when a cell of it holds surface water above the dry
// depth, and active when it or one of its eight neighbours is wet, or when a
// cell of it holds any water at all or a wetted share (a brush crossed it and
// left none): so every cell of a tile that is not active is bare, and what a
// solver computes there is the same at every step. The list of active tiles,
// in row-major order, is what a tiled stage's kernels loop over
// (docs/research/active-tiles.md).
//
// And the blocks: the same squares shifted up and left by half a tile, as the
// multigrid's second smoother takes them (water/multigrid). Block (x, y)
// lies over tiles (x - 1, y - 1) to (x, y), and is listed when one of those
// is wet: that covers every wet cell and the cells beside it.
//
// The multigrid's levels, each with cells twice as wide as the one before, have
// lists of their own (planCoarser): a tile there lies over four of the finer
// grid's and holds what they hold.
//
// The buffer, u32s: [0] the active count, [1] the retired count, [2] the
// blocks listed, [3] the count of tiles that are active without forceAll, then from [4] the active list, from [4 + T] the retired list
// (tiles that left the set, whose scratch a solver resets), from [4 + 2T] what
// each tile holds (1: some water or share, 2: wet), from [4 + 3T] each tile's
// active flag as last planned, and from [4 + 4T] the list of blocks, each
// y (tilesX + 1) + x. T: tileCount.

struct Params {
  nx: u32,
  ny: u32,
  tilesX: u32,
  tilesY: u32,
  dryDepthMm: f32,
  forceAll: u32, // 1: every tile active (tiles off)
  resetAll: u32, // 1: every tile not active is retired (scratch unknown)
  finerTilesX: u32, // the finer grid's (planCoarser)
  finerTilesY: u32,
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read_write> tiles: array<u32>;
@group(0) @binding(3) var<storage, read> wettedShare: array<f32>;
@group(0) @binding(4) var<storage, read> finer: array<u32>; // the finer grid's tiles

const tileSide = 16u;

fn tileCount() -> u32 { return p.tilesX * p.tilesY; }

var<workgroup> held: atomic<u32>;

// One workgroup per tile: what its cells hold.
@compute @workgroup_size(16, 16)
fn classify(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let first = local.x == 0u && local.y == 0u;
  if (first) { atomicStore(&held, 0u); }
  workgroupBarrier();
  let i = wg.x * tileSide + local.x;
  let j = wg.y * tileSide + local.y;
  if (i < p.nx && j < p.ny) {
    let c = j * p.nx + i;
    let h = surfaceWaterMm[c];
    if (h > p.dryDepthMm) { atomicOr(&held, 3u); }
    else if (h > 0.0 || wettedShare[c] > 0.0) { atomicOr(&held, 1u); }
  }
  workgroupBarrier();
  if (first) { tiles[4u + 2u * tileCount() + wg.y * p.tilesX + wg.x] = atomicLoad(&held); }
}

// Whether a tile from (x0, y0) to (x1, y1) is wet.
fn anyWet(x0: i32, y0: i32, x1: i32, y1: i32) -> bool {
  for (var y = max(y0, 0); y <= min(y1, i32(p.tilesY) - 1); y += 1) {
    for (var x = max(x0, 0); x <= min(x1, i32(p.tilesX) - 1); x += 1) {
      if (tiles[4u + 2u * tileCount() + u32(y) * p.tilesX + u32(x)] > 1u) { return true; }
    }
  }
  return false;
}

fn holdsOrNextToWet(t: u32) -> bool {
  let x = i32(t % p.tilesX);
  let y = i32(t / p.tilesX);
  return tiles[4u + 2u * tileCount() + t] != 0u || anyWet(x - 1, y - 1, x + 1, y + 1);
}

fn blockCount() -> u32 { return (p.tilesX + 1u) * (p.tilesY + 1u); }

// Whether block b is listed (the last column and row may lie off the sheet).
fn blockListed(b: u32) -> bool {
  let x = b % (p.tilesX + 1u);
  let y = b / (p.tilesX + 1u);
  if (x * tileSide >= p.nx + tileSide / 2u || y * tileSide >= p.ny + tileSide / 2u) { return false; }
  return p.forceAll != 0u || anyWet(i32(x) - 1, i32(y) - 1, i32(x), i32(y));
}

// Active and retired for tile t, and whether it is active without forceAll.
fn planned(t: u32) -> vec3u {
  if (t >= tileCount()) { return vec3u(0u); }
  let was = tiles[4u + 3u * tileCount() + t] != 0u;
  let holds = holdsOrNextToWet(t);
  let listed = p.forceAll != 0u || holds;
  let retired = !listed && (was || p.resetAll != 0u);
  return vec3u(select(0u, 1u, listed), select(0u, 1u, retired), select(0u, 1u, holds));
}

var<workgroup> sums: array<vec4u, 256>; // active, retired, active unforced, blocks

// One workgroup: each thread plans a run of tiles and of blocks (there are
// more blocks), a prefix sum gives each run its place in the lists.
fn planLists(l: u32) {
  let n = tileCount();
  let per = (blockCount() + 255u) / 256u;
  let begin = min(blockCount(), l * per);
  let end = min(blockCount(), begin + per);
  var own = vec4u(0u);
  for (var t = begin; t < end; t += 1u) {
    own += vec4u(planned(t), select(0u, 1u, blockListed(t)));
  }
  sums[l] = own;
  for (var offset = 1u; offset < 256u; offset *= 2u) {
    workgroupBarrier();
    var before = vec4u(0u);
    if (l >= offset) { before = sums[l - offset]; }
    workgroupBarrier();
    sums[l] += before;
  }
  workgroupBarrier();
  var at = sums[l] - own; // tiles of earlier runs
  for (var t = begin; t < end; t += 1u) {
    let k = planned(t);
    if (k.x != 0u) { tiles[4u + at.x] = t; }
    if (k.y != 0u) { tiles[4u + n + at.y] = t; }
    if (t < n) { tiles[4u + 3u * n + t] = k.x; }
    let block = blockListed(t);
    if (block) { tiles[4u + 4u * n + at.w] = t; }
    at += vec4u(k, select(0u, 1u, block));
  }
  if (l == 255u) {
    tiles[0] = sums[255].x;
    tiles[1] = sums[255].y;
    tiles[2] = sums[255].w;
    tiles[3] = sums[255].z;
  }
}

@compute @workgroup_size(256)
fn plan(@builtin(local_invocation_index) l: u32) { planLists(l); }

// The same on a coarser grid, after what its tiles hold.
@compute @workgroup_size(256)
fn planCoarser(@builtin(local_invocation_index) l: u32) {
  let finerHeld = 4u + 2u * p.finerTilesX * p.finerTilesY;
  for (var t = l; t < tileCount(); t += 256u) {
    let x = 2u * (t % p.tilesX);
    let y = 2u * (t / p.tilesX);
    var holds = 0u;
    for (var b = y; b < min(y + 2u, p.finerTilesY); b += 1u) {
      for (var a = x; a < min(x + 2u, p.finerTilesX); a += 1u) {
        holds |= finer[finerHeld + b * p.finerTilesX + a];
      }
    }
    tiles[4u + 2u * tileCount() + t] = holds;
  }
  storageBarrier();
  planLists(l);
}
`,Vr=12,Hr=.9,Ur=1.25,Wr=32;function Gr(e,t,n,r){let i=(t,n,r)=>{let i=Math.ceil(t/16),a=Math.ceil(n/16),o=i*a,s=(i+1)*(a+1),c=new ArrayBuffer(48),l=new Uint32Array(c);return l.set([t,n,i,a]),l.set([r?.tilesX??0,r?.tilesY??0],7),{tilesX:i,tilesY:a,tileCount:o,blockCount:s,buffer:e.createBuffer({label:`active tiles`,size:(4+4*o+s)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),data:c,u32:l,f32:new Float32Array(c),params:Bt(e,`tiles params`,48),planGroup:null,workgroups:o,blockWorkgroups:s}},a=i(t.nx,t.ny,null),o=[a];for(let{nx:e,ny:n}=t;e=Math.ceil(e/2),n=Math.ceil(n/2),!(Math.ceil(e/16)*Math.ceil(n/16)<Vr);)o.push(i(e,n,o.at(-1)));let s=null,c=null,l=Vt(e,Br,`tiles`,[`classify`,`plan`,`planCoarser`]).then(t=>{let i=(t,n)=>e.createBindGroup({label:`tiles`,layout:t.getBindGroupLayout(0),entries:Object.entries(n).map(([e,t])=>({binding:Number(e),resource:{buffer:t}}))});c=i(t[0],{0:a.params,1:n,2:a.buffer,3:r}),o.forEach((e,n)=>{e.planGroup=i(t[n===0?1:2],{0:e.params,2:e.buffer,...n>0?{4:o[n-1].buffer}:{}})}),s=t}),u=!0,d=null,f=-1,p=!1,m=Gt(e,`active tiles`,a.buffer,16,(e,t)=>{t<f||(f=t,d=new Uint32Array(e.buffer)[3])});return{list:{buffer:a.buffer,tilesX:a.tilesX,tileCount:a.tileCount,coarser:o.slice(1),get workgroups(){return a.workgroups},get blockWorkgroups(){return a.blockWorkgroups},get whole(){return p},get lastActive(){return d},poll:()=>m.poll(),recordReadback:(e,t)=>m.record(e,t),prepare(t,n){p=n||(d??0)>=Hr*a.tileCount;let r=p||d===null?1/0:Math.max(Wr,Math.ceil(d*Ur));for(let n of o)n.workgroups=Math.min(n.tileCount,r),n.blockWorkgroups=Math.min(n.blockCount,r),n.f32[4]=t.dryDepthMm,n.u32[5]=+!!p,n.u32[6]=+!!u,e.queue.writeBuffer(n.params,0,n.data);u=!1},record(e){let[t,n,r]=s;e.setPipeline(t),e.setBindGroup(0,c),e.dispatchWorkgroups(a.tilesX,a.tilesY),o.forEach((t,i)=>{e.setPipeline(i===0?n:r),e.setBindGroup(0,t.planGroup),e.dispatchWorkgroups(1)})},reset(){u=!0},destroy(){m.destroy();for(let e of o)e.buffer.destroy(),e.params.destroy()}},ready:l}}async function Kr(e,t,n,r,i,a,o,s){let c=new Map,l=n.stages.some(e=>e.solvers.some(e=>r[e]?.tiled))?Gr(e,a,t.buffer(`surfaceWaterMm`),t.buffer(C)):null,u=l?.list??null,d=o,f=!0,p=n.stages.flatMap(e=>e.solvers),[m]=await Promise.all([Promise.all(p.map(n=>{let c=i[n];if(!c)throw Error(`no GPU solver named "${n}"`);return c(e,t.scoped(r[n]),a,o,s,u)})),l?.ready]);return p.forEach((e,t)=>c.set(e,m[t])),{record(e,t,n){for(let[r,i]of t.stages.entries()){let a=e(r),o=i.solvers.map(e=>c.get(e));for(let e of o){if(e.info.pingPong&&i.substeps%2!=0)throw Error(`stage "${i.name}": ${e.info.name} needs an even substep count, got ${i.substeps}`);e.prepare?.(i.dtS,n,t.values[e.info.name])}if(u&&o.some(e=>e.info.tiled)){if(i.substeps>8)throw Error(`stage "${i.name}": its tiles are planned for 8 substeps, got ${i.substeps}`);if(u.prepare(d,!f),u.record(a),!u.whole)for(let e of o)e.recordRetire?.(a)}for(let e=0;e<i.substeps;e+=1)for(let t of o)t.recordSubstep(a,e)}},setParams(e,t){d=e;for(let n of c.values())n.setParams?.(e,t)},setActiveTiles(e){f=e},resetTiles(){u?.reset()},get activeTiles(){return u?{active:f?u.lastActive:u.tileCount,of:u.tileCount}:null},poll(){u?.poll()},recordReadbacks(e,t){u?.recordReadback(e,t)},destroy(){for(let e of c.values())e.destroy?.();u?.destroy()}}}var qr=`// The deepest surface water on the sheet, the most a cell's vehicle pull
// weighs in the surface flow's stability limit (cellVehiclePullMm4PerS2 in
// surfaceFlow.ts, the twin), the most water a cell's paper holds, and the
// most gum still to set where paint has dried. None is ever negative, and for
// non-negative floats the order of their bit patterns as u32 is the order of
// the numbers, so atomicMax on the bits finds the largest.

struct Params {
  dryDepthMm: f32,
  // What the vehicle takes off the surface tension, over ρ: from a full
  // surface, and at most (mm³/s²); the water's own, not a step's share of
  // it. And the concentration that half fills the surface (g/L).
  tensionLossMost: f32,
  tensionLossCap: f32,
  tensionHalfLossGPerL: f32,
  setAt: f32,        // the set share at which paint is dry (dryAtSet)
  pigmentCount: u32, // 0 with no pigment in the stack
};

@group(0) @binding(0) var<storage, read> surfaceWaterMm: array<f32>;
// (deepest water, most pull, most paper water, most unset) as bits; cleared
// to 0 before the pass.
@group(0) @binding(1) var<storage, read_write> maxBits: array<atomic<u32>, 4>;
@group(0) @binding(2) var<storage, read> vehicleGPerM2: array<f32>;
@group(0) @binding(3) var<storage, read> depositSetFraction: array<f32>;
@group(0) @binding(4) var<uniform> p: Params;
@group(0) @binding(5) var<storage, read> paperWaterMm: array<f32>;
// Pigment k of cell c at c * pigmentCount + k.
@group(0) @binding(6) var<storage, read> depositedGPerM2: array<f32>;
@group(0) @binding(7) var<storage, read> pitGPerM2: array<f32>;
@group(0) @binding(8) var<storage, read> surfaceCoverage: array<f32>;

var<workgroup> groupMaxBits: array<atomic<u32>, 4>; // workgroup memory starts at zero

// How far the gum of a dry cell's paint is from dry: 0 once it is, or where
// nothing has settled (setGum in pigment/settleLift sets the same cells).
fn unsetShare(c: u32) -> f32 {
  let b = depositSetFraction[c];
  if (b >= p.setAt) { return 0.0; }
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    if (depositedGPerM2[i] + pitGPerM2[i] > 0.0) { return 1.0 - b; }
  }
  return 0.0;
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
  if (id.x < arrayLength(&surfaceWaterMm)) {
    let waterMm = surfaceWaterMm[id.x];
    atomicMax(&groupMaxBits[0], bitcast<u32>(max(waterMm, 0.0)));
    // Π h = min(Π_s θ, Π_max) h, θ what covers the surface or will at rest,
    // c / (c + c_h), c = D / h and D the dissolved vehicle; none on a dry surface.
    let dissolved = (1.0 - depositSetFraction[id.x]) * vehicleGPerM2[id.x];
    if (waterMm > p.dryDepthMm) {
      let gPerL = max(dissolved, 0.0) / waterMm;
      let filled = max(surfaceCoverage[id.x], gPerL / (gPerL + p.tensionHalfLossGPerL));
      let pull = min((p.tensionLossMost * filled) * waterMm, p.tensionLossCap * waterMm);
      atomicMax(&groupMaxBits[1], bitcast<u32>(pull));
    }
    atomicMax(&groupMaxBits[2], bitcast<u32>(max(paperWaterMm[id.x], 0.0)));
    if (waterMm <= p.dryDepthMm) { atomicMax(&groupMaxBits[3], bitcast<u32>(unsetShare(id.x))); }
  }
  workgroupBarrier();
  // One global atomic per workgroup instead of one per cell.
  if (local == 0u) {
    for (var v = 0u; v < 4u; v += 1u) { atomicMax(&maxBits[v], atomicLoad(&groupMaxBits[v])); }
  }
}
`;async function Jr(e,t,n,r,i){let[a]=await Vt(e,qr,`maxDepth`),o=e.createBuffer({label:`maxDepth result`,size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),s=new Float32Array(8);new Uint32Array(s.buffer)[5]=t.deposits?.pigmentCount??0;let c=Bt(e,`maxDepth params`,s.byteLength),l=t=>{s[0]=t.dryDepthMm,s[1]=xe(Z(t),t),s[2]=xe(t.tensionLossCapNPerM,t),s[3]=t.tensionHalfLossGPerL,s[4]=O,e.queue.writeBuffer(c,0,s)};l(r);let u=e.createBindGroup({label:`maxDepth`,layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:t.surfaceWaterMm}},{binding:1,resource:{buffer:o}},{binding:2,resource:{buffer:t.vehicleGPerM2}},{binding:3,resource:{buffer:t.depositSetFraction}},{binding:4,resource:{buffer:c}},{binding:5,resource:{buffer:t.paperWaterMm}},{binding:6,resource:{buffer:t.deposits?.evenGPerM2??t.paperWaterMm}},{binding:7,resource:{buffer:t.deposits?.pitGPerM2??t.paperWaterMm}},{binding:8,resource:{buffer:t.surfaceCoverage}}]}),d=Gt(e,`maxDepth`,o,16,(e,t)=>i({maxDepthMm:e[0]??0,maxVehiclePullMm4PerS2:e[1]??0,maxPaperWaterMm:e[2]??0,maxUnsetShare:e[3]??0,stepIndex:t}));return{poll:()=>d.poll(),record(e,t){if(!d.free)return;e.clearBuffer(o);let r=e.beginComputePass({label:`maxDepth`});r.setPipeline(a),r.setBindGroup(0,u),r.dispatchWorkgroups(Math.ceil(n/256)),r.end(),d.record(e,t)},setParams:l,destroy(){d.destroy(),o.destroy(),c.destroy()}}}function Yr(e,t){let n=Math.max(0,e),r=Math.max(0,t),i=Math.sqrt(n*(n+2*r)),a=Math.exp(-i),o=i*i,s=i<.05?1-o/3+2*o*o/15:(1-a*a)/(1+a*a)/i,c=2*a/(1+a*a),l=(r+n)*s+1;return[r*s/l,c/l]}function Xr(e,t){let n=e,r=t,i=.5*(n+(r-n+1)/r),a=Math.sqrt(i*i-1),o=(a*a-(i-n)*(i-1))/(a*(1-n)),s=.5*Math.log((o+1)/(o-1))/a;return[s*(i-1),s]}var Zr=(e,t,n)=>e+t*t*n/(1-e*n),Qr=(e,t,n)=>t>0?e+(n/t-e)*(1-Math.exp(-t)):e,$r=(e,t)=>e.reduce((e,n)=>{let r=0,i=0;return n.forEach((e,n)=>{let a=Math.max(0,e)*t[n].areaM2PerG;r+=a,i+=a*t[n].driedScatterShare}),Qr(e,r,i)},0);function ei(e,t,n){let r=0,i=0;return e.forEach((e,a)=>{e>0&&(r+=e*t[a].K[n],i+=e*t[a].S[n])}),[r,i]}function ti(e,t,n){return e.map((e,r)=>{let i=e;for(let e of t){let[t,a]=ei(e,n,r);if(t===0&&a===0)continue;let[o,s]=Yr(t,a);i=Zr(o,s,i)}return i})}function ni(e,t){let n=n=>e.reduce((e,r,i)=>e+r*t.toLinearSrgb[n*t.count+i],0);return[n(0),n(1),n(2)]}function ri(e){let t=Math.min(1,Math.max(0,e));return t<=.0031308?12.92*t:1.055*t**(1/2.4)-.055}function ii(e,t){return`#`+ni(e,t).map(e=>Math.round(255*ri(e)).toString(16).padStart(2,`0`)).join(``)}Array.from({length:31},(e,t)=>400+10*t);var ai={"synthetic ultramarine":[.0794,.0943,.1154,.1421,.1695,.178,.1528,.1069,.0662,.0476,.0415,.0404,.0396,.0388,.0387,.0383,.038,.0381,.038,.0379,.0382,.0382,.0383,.0384,.0384,.0389,.0394,.0398,.0404,.0417,.0438],"quinacridone red":[.0822,.0794,.0713,.0626,.0551,.0494,.0473,.045,.044,.0441,.0433,.0435,.0443,.045,.0448,.0447,.0469,.0533,.066,.0879,.1359,.2292,.3381,.4161,.4677,.5126,.5531,.589,.6217,.6537,.6861],"burnt sienna":[.0461,.0462,.0466,.0471,.048,.0481,.0487,.0486,.0491,.0499,.0505,.0516,.0527,.0541,.0567,.0609,.0683,.0792,.0934,.1093,.1249,.1389,.1514,.1619,.1709,.18,.1888,.1968,.2055,.214,.2232],"hansa yellow":[.0424,.0424,.0426,.0423,.043,.0425,.0436,.044,.0458,.0512,.0766,.1457,.2755,.4291,.5663,.6606,.7152,.7506,.7777,.7983,.8132,.824,.8335,.8434,.8521,.8618,.8682,.8713,.8721,.8729,.875]},oi=[[.01431,396e-6,.06785],[.04351,.00121,.2074],[.13438,.004,.6456],[.2839,.0116,1.3856],[.34828,.023,1.74706],[.3362,.038,1.77211],[.2908,.06,1.6692],[.19536,.09098,1.28764],[.09564,.13902,.81295],[.03201,.20802,.46518],[.0049,.323,.272],[.0093,.503,.1582],[.06327,.71,.07825],[.1655,.862,.04216],[.2904,.954,.0203],[.43345,.99495,.00875],[.5945,.995,.0039],[.7621,.952,.0021],[.9163,.87,.00165],[1.0263,.757,.0011],[1.0622,.631,8e-4],[1.0026,.503,34e-5],[.85445,.381,19e-5],[.6424,.265,5e-5],[.4479,.175,2e-5],[.2835,.107,0],[.1649,.061,0],[.0874,.032,0],[.04677,.017,0],[.0227,.00821,0],[.011359,.004102,0]],si=[82.7549,91.486,93.4318,86.6823,104.865,117.008,117.812,114.861,115.923,108.811,109.354,107.802,104.79,107.689,104.405,104.046,100,96.3342,95.788,88.6856,90.0062,89.5991,87.6987,83.2886,83.6992,80.0268,80.2146,82.2778,78.2842,69.7213,71.6091],ci=[3.2406,-1.5372,-.4986,-.9689,1.8758,.0415,.0557,-.204,1.057],li=31,ui=5e-4,di=[`lunar black`,`titanium white`];function fi(e){if(di.includes(e.name))return Array(li).fill(1);let t=ai[e.name];if(!t)throw Error(`no spectrum for "${e.name}"`);let n=Math.min(...t)-ui,r=t.map(e=>{let t=Math.min(.995,e-n);return(1-t)**2/(2*t)}),i=Math.max(...r);return r.map(e=>e/i)}var pi=e=>({K:fi(e).map(t=>t*e.absorptionM2PerG),S:Array(li).fill(e.scatteringM2PerG)}),mi=(()=>{let e=oi.reduce((e,[,t],n)=>e+t*si[n],0),t=[];for(let n=0;n<3;n+=1){let r=oi.map((t,r)=>si[r]*(ci[3*n]*t[0]+ci[3*n+1]*t[1]+ci[3*n+2]*t[2])/e),i=r.reduce((e,t)=>e+t,0);t.push(...r.map(e=>e/i))}return t})();(()=>{let e=oi.reduce((e,[,t],n)=>e+t*si[n],0);return oi.map(([,t],n)=>t*si[n]/e)})();var hi=oi.map(([e,t,n],r)=>(e+t+n)*si[r]);function gi(e){let t=hi.reduce((e,t)=>e+t,0),n=[0],r=0;for(let i=0;i<30&&n.length<e;i+=1){r+=hi[i];let a=li-(i+1),o=e-n.length;(r>=t*n.length/e||a<=o)&&n.push(i+1)}return n.push(li),n}function _i(e){let t=gi(e),n=[];for(let r=0;r<3;r+=1)for(let i=0;i<e;i+=1){let e=0;for(let n=t[i];n<t[i+1];n+=1)e+=mi[r*li+n];n.push(e)}return{count:e,toLinearSrgb:n}}function vi(e,t){let n=gi(t);return Array.from({length:t},(t,r)=>{let i=0,a=0;for(let t=n[r];t<n[r+1];t+=1)i+=e[t]*hi[t],a+=hi[t];return i/a})}var yi=e=>e.tubePaintGPerL/9*.05;function bi(e,t,n){let r=t=>Yr(n*e.K[t],n*e.S[t]),i=vi(e.K.map((e,t)=>Zr(...r(t),1)),t),a=vi(e.K.map((e,t)=>r(t)[0]),t),o=[],s=[];return i.forEach((e,t)=>{let r=Math.min(.9995,Math.max(1e-4,e)),[i,c]=Xr(r,Math.min(r*.9995,Math.max(1e-5,a[t])));o.push(i/n),s.push(c/n)}),{K:o,S:s}}var xi=Array.from({length:li},(e,t)=>.92-.3*Math.exp(-(10*t)/45)),Si=Array(li).fill(.9),Ci=_i(12),wi=e=>vi(e?Si:xi,12),Ti=e=>bi(pi(e),12,yi(e)),Ei=(e,t)=>({areaM2PerG:1.5/(e.densityGPerCm3*e.diameterUm),driedScatterShare:e.driedScatterShare*t}),Di=(t,n)=>{let r=t.flocDiameterUm===void 0?1:n,i=(t.flocDiameterUm??t.diameterUm)*1e-6,a=e*.001;return r*t.densityGPerCm3*1e6*Math.PI*i**3/(6*a**2)};function Oi(e,t,n,r=Ci){let i=new Float32Array(360);i.set(n,348),t.forEach((e,t)=>{i[324+t]=e.areaM2PerG,i[336+t]=e.areaM2PerG*e.driedScatterShare}),e.forEach((e,t)=>{i.set(e.K.slice(0,r.count),t*12),i.set(e.S.slice(0,r.count),(12+t)*12)});for(let e=0;e<3;e+=1)i.set(r.toLinearSrgb.slice(e*r.count,(e+1)*r.count),288+e*12);return i}var ki=`// The fold of dry paint, its cells' side. The model is in dryPaint.twin.ts.
// findWet, nearestAcross and keepShares find what each cell keeps live, markBlocks and
// listBlocks the blocks of the paper's colour that takes; then foldBake.wgsl
// draws it there; then settle and forget empty it here.

struct Params {
  nx: u32,
  ny: u32,
  pigmentCount: u32,
  dryDepthMm: f32,
  mmPerGPerM2: array<vec4f, 3>, // each pigment's, four to a vector
  gumMmPerGPerM2: f32,
  reachTexels: u32,             // of touchReachMm, a cell's
  everything: u32,              // 1: fold all of it, wet or not (a saved coat)
  blocksAcross: u32,
  blocksDown: u32,
  cellsPerBlock: f32,
};

@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read> surfaceWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read> depositSetFraction: array<f32>;
@group(0) @binding(3) var<storage, read_write> depositedGPerM2: array<f32>;
@group(0) @binding(4) var<storage, read_write> pitGPerM2: array<f32>;
@group(0) @binding(5) var<storage, read_write> peakGPerM2: array<f32>;
@group(0) @binding(6) var<storage, read_write> paperGPerM2: array<f32>;
@group(0) @binding(7) var<storage, read_write> vehicleGPerM2: array<f32>;
@group(0) @binding(8) var<storage, read_write> dryPaintMm: array<vec2f>;
@group(0) @binding(9) var<storage, read_write> touchedShare: array<f32>;
@group(0) @binding(10) var<storage, read_write> touchReachMm: array<f32>;
@group(0) @binding(11) var<storage, read_write> near: array<u32>; // cells to the nearest wet one across
@group(0) @binding(12) var<storage, read_write> kept: array<f32>;

// Per block 1 where paint is to be folded, then the list of those.
@group(0) @binding(13) var<storage, read_write> marks: array<atomic<u32>>;
@group(0) @binding(14) var<storage, read_write> blocks: array<u32>; // x | y << 16
// Dispatches: each batch's, then one of all the blocks for each coarser level.
@group(0) @binding(15) var<storage, read_write> calls: array<u32>;

const batchBlocks = 16u; // batchBlocks in fold.gpu.ts
const dryAtSet = 0.99;   // dryPaint.ts
const reach = 10;        // foldReachCells there

fn isWet(c: u32) -> bool {
  if (surfaceWaterMm[c] > p.dryDepthMm) { return true; }
  if (depositSetFraction[c] >= dryAtSet) { return false; }
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    if (depositedGPerM2[i] + pitGPerM2[i] > 0.0) { return true; }
  }
  return false;
}

// 1 in \`kept\` for now, where a cell is wet.
@compute @workgroup_size(8, 8)
fn findWet(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  kept[c] = select(0.0, 1.0, p.everything == 0u && isWet(c));
}

@compute @workgroup_size(8, 8)
fn nearestAcross(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  var least = reach + 1;
  for (var d = -reach; d <= reach; d += 1) {
    let i = i32(id.x) + d;
    if (i < 0 || i >= i32(p.nx)) { continue; }
    if (kept[id.y * p.nx + u32(i)] == 1.0) { least = min(least, abs(d)); }
  }
  near[id.y * p.nx + id.x] = u32(least);
}

@compute @workgroup_size(8, 8)
fn keepShares(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  var least = reach + 1;
  for (var d = -reach; d <= reach; d += 1) {
    let j = i32(id.y) + d;
    if (j < 0 || j >= i32(p.ny)) { continue; }
    least = min(least, max(abs(d), i32(near[u32(j) * p.nx + id.x])));
  }
  kept[id.y * p.nx + id.x] = select(exp2(-f32(least)), 0.0, least > reach);
}

@compute @workgroup_size(8, 8)
fn markBlocks(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  if (kept[c] == 1.0) { return; }
  var held = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    held += depositedGPerM2[i] + pitGPerM2[i] + peakGPerM2[i] + paperGPerM2[i];
  }
  if (held <= 0.0) { return; }
  // Its paint is drawn up to three cells off (paint.wgsl, its past edges).
  let most = vec2u(p.blocksAcross, p.blocksDown) - 1u;
  let first = vec2u(max(vec2f(id.xy) - 3.0, vec2f(0.0)) / p.cellsPerBlock);
  let last = min(vec2u((vec2f(id.xy) + 4.0) / p.cellsPerBlock), most);
  for (var b = first.y; b <= last.y; b += 1u) {
    for (var a = first.x; a <= last.x; a += 1u) { atomicStore(&marks[b * p.blocksAcross + a], 1u); }
  }
}

@compute @workgroup_size(1)
fn listBlocks() {
  var found = 0u;
  let count = p.blocksAcross * p.blocksDown;
  for (var t = 0u; t < count; t += 1u) {
    if (atomicExchange(&marks[t], 0u) == 0u) { continue; }
    blocks[found] = (t % p.blocksAcross) | ((t / p.blocksAcross) << 16u);
    found += 1u;
  }
  let batches = (count + batchBlocks - 1u) / batchBlocks;
  for (var n = 0u; n < batches; n += 1u) {
    let done = min(found, n * batchBlocks);
    call(n, 16u, min(batchBlocks, found - done));
  }
  call(batches, 8u, found);
  call(batches + 1u, 4u, found);
  call(batches + 2u, 2u, found);
}

fn call(n: u32, side: u32, blocksOf: u32) {
  calls[3u * n] = side;
  calls[3u * n + 1u] = side;
  calls[3u * n + 2u] = blocksOf;
}

@compute @workgroup_size(8, 8)
fn settle(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  let keep = kept[c];
  if (keep == 1.0) { return; }
  var restMm = 0.0;
  var pitMm = 0.0;
  var laid = 0.0;
  var inPits = 0.0;
  for (var k = 0u; k < p.pigmentCount; k += 1u) {
    let i = c * p.pigmentCount + k;
    let mm = p.mmPerGPerM2[k / 4u][k % 4u];
    let even = depositedGPerM2[i];
    let pit = pitGPerM2[i];
    let peak = peakGPerM2[i] * touchedShare[c];
    restMm += (even + peak) * mm;
    pitMm += pit * mm;
    laid += even + pit + peak;
    inPits += pit;
    depositedGPerM2[i] = even * keep;
    pitGPerM2[i] = pit * keep;
    peakGPerM2[i] = peakGPerM2[i] * keep;
    paperGPerM2[i] = paperGPerM2[i] * keep;
  }
  var gumMm = 0.0;
  var gumInPitsMm = 0.0;
  if (laid > 0.0) {
    gumMm = vehicleGPerM2[c] * p.gumMmPerGPerM2;
    gumInPitsMm = gumMm * (inPits / laid);
  }
  dryPaintMm[c] += (1.0 - keep) * vec2f((restMm + pitMm) + gumMm, pitMm + gumInPitsMm);
  vehicleGPerM2[c] = vehicleGPerM2[c] * keep;
}

// Where nothing is left live, a dry brush's reach starts again.
@compute @workgroup_size(8, 8)
fn forget(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.nx || id.y >= p.ny) { return; }
  let c = id.y * p.nx + id.x;
  if (kept[c] > 0.0 || touchedShare[c] == 0.0) { return; }
  touchedShare[c] = 0.0;
  for (var t = 0u; t < p.reachTexels; t += 1u) { touchReachMm[c * p.reachTexels + t] = 0.0; }
}
`,Ai=`// The fold of dry paint, its picture's side: each texel of the paper's colour
// with the paint being folded drawn over it, by the picture's own functions
// (paint.wgsl, prepended, with folding and edged on). Only the blocks that
// hold paint to fold (foldCells.wgsl, findBlocks), a batch at a time into a
// buffer, which foldStore.wgsl writes back: a dispatch does not read and
// write one texture.
//
// The colour, per texel: the reflectance of 12 bands as square roots, a byte
// each (the eye's steps are near even in the root), four to a layer; then the
// white light of the dried surface (colour/km.ts, driedSurface), and the share
// of its light the sheet keeps when its paper is wet. Bare paper keeps
// 1 - wetDarkening, and under paint that hides it nearly all: found by drawing
// the paint over the wet sheet too.

@group(1) @binding(0) var<uniform> firstBlock: vec4u; // x: the batch's first in \`blocks\`
@group(0) @binding(20) var<storage, read> kept: array<f32>;
@group(0) @binding(21) var<storage, read_write> texels: array<u32>;
@group(0) @binding(22) var sheet: texture_2d_array<f32>;

@group(0) @binding(23) var<storage, read> blocks: array<u32>; // x | y << 16

const blockTexels = 128u; // blockTexels in fold.gpu.ts

@compute @workgroup_size(8, 8)
fn bake(@builtin(global_invocation_id) id: vec3u) {
  let block = blocks[firstBlock.x + id.z];
  let at = vec2u(block & 0xffffu, block >> 16u) * blockTexels + id.xy;
  if (any(at >= textureDimensions(sheet))) { return; }
  let mm = (vec2f(at) + 0.5) * grainTexelMm;
  let b = bilinear(mm);
  let part = 1.0 - vec4f(kept[b.i00], kept[b.i10], kept[b.i01], kept[b.i11]);
  var dry: Bands;
  for (var v = 0u; v < bandVecs; v += 1u) {
    let root = textureLoad(sheet, at, v, 0);
    dry[v] = root * root;
  }
  let was = textureLoad(sheet, at, bandVecs, 0);
  var rest = was;
  var painted = false;
  if (any(part > vec4f(0.0))) {
    let around = cellsAround(b);
    var here = paintHere(mm, b, around);
    if (here.paints != 0u) {
      painted = true;
      drawPart(&here, part);
      let grain = grainHere(mm);
      let onPeaks = peakCoverage(mm, here.peakWeights, grain.heightMm.x, grain.softMm);
      let inPits = pitWeight(grain.heightMm.x);
      for (var v = 0u; v < bandVecs; v += 1u) { overWet[v] = dry[v] * was.g; }
      var surface = was.r;
      paintOn(&here, onPeaks, inPits, &dry, &surface);
      var light = 0.0;
      var wetLight = 0.0;
      for (var v = 0u; v < bandVecs; v += 1u) {
        light += dot(dry[v], vec4f(1.0));
        wetLight += dot(overWet[v], vec4f(1.0));
      }
      rest = vec4f(surface, wetLight / max(light, 1e-6), 0.0, 0.0);
    }
  }
  let layer = blockTexels * blockTexels;
  let word = id.z * (bandVecs + 1u) * layer + id.y * blockTexels + id.x;
  for (var v = 0u; v < bandVecs; v += 1u) {
    // As it was to the bit where nothing is folded.
    let root = select(textureLoad(sheet, at, v, 0), sqrt(max(dry[v], vec4f(0.0))), painted);
    texels[word + v * layer] = pack4x8unorm(root);
  }
  texels[word + bandVecs * layer] = pack4x8unorm(rest);
}
`,ji=`// The fold's last passes over its blocks: what foldBake.wgsl drew goes into the
// paper's colour, and then the colour averaged over 2, 4 and 8 texels, for a
// picture drawn smaller. Light is averaged, not its root (foldBake.wgsl's
// bytes).
@group(0) @binding(0) var finer: texture_2d_array<f32>;
@group(0) @binding(1) var sheet: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> texels: array<u32>;
@group(0) @binding(3) var<storage, read> blocks: array<u32>;
@group(1) @binding(0) var<uniform> firstBlock: vec4u;

// bandVecs is set ahead of this file.
const blockTexels = 128u;

@compute @workgroup_size(8, 8)
fn store(@builtin(global_invocation_id) id: vec3u) {
  let block = blocks[firstBlock.x + id.z];
  let at = vec2u(block & 0xffffu, block >> 16u) * blockTexels + id.xy;
  if (any(at >= textureDimensions(sheet))) { return; }
  let layer = blockTexels * blockTexels;
  let word = id.z * (bandVecs + 1u) * layer + id.y * blockTexels + id.x;
  for (var v = 0u; v <= bandVecs; v += 1u) {
    textureStore(sheet, at, v, unpack4x8unorm(texels[word + v * layer]));
  }
}

// groups: 8 x 8 texels of the coarser each, so a block takes fewer a level.
fn average(at: vec2u) {
  if (any(at >= textureDimensions(sheet))) { return; }
  let last = textureDimensions(finer) - 1u;
  for (var layer = 0u; layer <= bandVecs; layer += 1u) {
    var sum = vec4f(0.0);
    for (var s = 0u; s < 4u; s += 1u) {
      let t = textureLoad(finer, min(2u * at + vec2u(s & 1u, s >> 1u), last), layer, 0);
      sum += select(t, t * t, layer < bandVecs);
    }
    sum *= 0.25;
    textureStore(sheet, at, layer, select(sum, sqrt(sum), layer < bandVecs));
  }
}

// The blocks', at the level whose blocks are groups x 8 texels wide.
@compute @workgroup_size(8, 8)
fn halfBlocks(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let block = blocks[id.z];
  average(vec2u(block & 0xffffu, block >> 16u) * groups.x * 8u + id.xy);
}

// The whole sheet's, when it was written from a file.
@compute @workgroup_size(8, 8)
fn halfAll(@builtin(global_invocation_id) id: vec3u) { average(id.xy); }
`,Mi=128,Ni=16,Pi=4,Fi=4;async function Ii(t,n,i,a,o){let s=i?Math.round(n.nx*n.cellMm/e):1,c=i?Math.round(n.ny*n.cellMm/e):1,l=i?Pi:1,u=t.createTexture({label:`dry colour`,size:[s,c,Fi],mipLevelCount:l,format:`rgba8unorm`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC}),d=!1,f=e=>{let n=t.createCommandEncoder({label:`bare paper`});for(let t=0;t<l;t+=1)for(let r=0;r<Fi;r+=1){let i=t=>Math.sqrt(e[4*r+t]??0);n.beginRenderPass({label:`bare paper`,colorAttachments:[{view:u.createView({dimension:`2d`,baseMipLevel:t,mipLevelCount:1,baseArrayLayer:r,arrayLayerCount:1}),loadOp:`clear`,storeOp:`store`,clearValue:r<3?[i(0),i(1),i(2),i(3)]:[0,.8,0,0]}]}).end()}t.queue.submit([n.finish()]),d=!1};if(!i)return{texture:u,fold:()=>{},blank:f,painted:!1,read:async()=>({widthTexels:0,heightTexels:0,bytes:new Uint8Array}),write:()=>{},setParams:()=>{},bind:()=>{},destroy:()=>u.destroy()};let[p,m,h]=[Vt(t,ki,`fold`,[`findWet`,`nearestAcross`,`keepShares`,`markBlocks`,`listBlocks`,`settle`,`forget`]),t.createShaderModule({label:`fold bake`,code:`${a}\n${Ai}`}),Vt(t,`const bandVecs = 3u;\n${ji}`,`fold store`,[`store`,`halfBlocks`,`halfAll`])],[[g,_,v,y,b,x,S],C,[w,T,E]]=await Promise.all([p,t.createComputePipelineAsync({label:`fold bake`,layout:`auto`,compute:{module:m,entryPoint:`bake`,constants:{folding:1,edged:1}}}),h]),D=new ArrayBuffer(96),O=new Uint32Array(D),ee=new Float32Array(D);O.set([n.nx,n.ny,o]),O[17]=r(n.cellMm)**2;let ne=Math.ceil(s/Mi),A=Math.ceil(c/Mi),j=ne*A,M=Math.ceil(j/Ni);O.set([ne,A],19),ee[21]=Mi*e/n.cellMm;let re=[0,1].map(e=>Bt(t,`fold params ${e}`,96)),ie=n.nx*n.ny,N=(e,n,r=0)=>t.createBuffer({label:e,size:n,usage:GPUBufferUsage.STORAGE|r}),P=N(`fold near`,ie*4),F=N(`fold kept`,ie*4),I=N(`fold texels`,Ni*Mi**2*Fi*4),L=N(`fold marks`,j*4),R=N(`fold blocks`,j*4),z=N(`fold calls`,(M+Pi-1)*12,GPUBufferUsage.INDIRECT),B=Bt(t,`fold batches`,M*256);for(let e=0;e<M;e+=1)t.queue.writeBuffer(B,e*256,new Uint32Array([e*Ni,0,0,0]));let V=e=>Array.from({length:M},(n,r)=>t.createBindGroup({label:`fold batch`,layout:e.getBindGroupLayout(1),entries:[{binding:0,resource:{buffer:B,offset:r*256,size:16}}]})),H=V(C),U=V(w),W=e=>u.createView({dimension:`2d-array`,baseMipLevel:e,mipLevelCount:1}),G=t.createBindGroup({label:`fold store`,layout:w.getBindGroupLayout(0),entries:[{binding:1,resource:W(0)},{binding:2,resource:{buffer:I}},{binding:3,resource:{buffer:R}}]}),ae=(e,n)=>Array.from({length:l-1},(r,i)=>t.createBindGroup({label:`dry mips`,layout:e.getBindGroupLayout(0),entries:[{binding:0,resource:W(i)},{binding:1,resource:W(i+1)},...n?[{binding:3,resource:{buffer:R}}]:[]]})),oe=ae(T,!0),K=ae(E,!1),q=null,se=null;return{texture:u,blank:f,get painted(){return d},setParams(e,n){ee[3]=e.dryDepthMm,ee.set(te(n.pigments),4),ee[16]=k,re.forEach((e,n)=>{O[18]=n,t.queue.writeBuffer(e,0,D)})},bind(e,n){let r={1:e.surfaceWaterMm,2:e.depositSetFraction,3:e.depositedGPerM2,4:e.pitGPerM2,5:e.peakGPerM2,6:e.paperGPerM2,7:e.vehicleGPerM2,8:e.dryPaintMm,9:e.touchedShare,10:e.touchReachMm,11:P,12:F,13:L,14:R,15:z},i=(e,n,i)=>t.createBindGroup({label:`fold`,layout:e.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n}},...i.map(e=>({binding:e,resource:{buffer:r[e]}}))]});q={cells:re.map(e=>[i(g,e,[1,2,3,4,12]),i(_,e,[11,12]),i(v,e,[11,12]),i(y,e,[3,4,5,6,12,13]),i(b,e,[13,14,15])]),settle:re.map(e=>[i(x,e,[3,4,5,6,7,8,9,12]),i(S,e,[9,10,12])])},se=t.createBindGroup({label:`fold bake`,layout:C.getBindGroupLayout(0),entries:[...n,{binding:20,resource:{buffer:F}},{binding:21,resource:{buffer:I}},{binding:22,resource:W(0)},{binding:23,resource:{buffer:R}}]})},fold(e,t=!1){if(!q||!se)return;d=!0;let r=+!!t,i=e.beginComputePass({label:`fold`}),a=(e,t)=>e.forEach((e,r)=>{i.setPipeline(e),i.setBindGroup(0,t[r]),e===b?i.dispatchWorkgroups(1):i.dispatchWorkgroups(Math.ceil(n.nx/8),Math.ceil(n.ny/8))});a([g,_,v,y,b],q.cells[r]);for(let e=0;e<M;e+=1)i.setPipeline(C),i.setBindGroup(0,se),i.setBindGroup(1,H[e]),i.dispatchWorkgroupsIndirect(z,e*12),i.setPipeline(w),i.setBindGroup(0,G),i.setBindGroup(1,U[e]),i.dispatchWorkgroupsIndirect(z,e*12);i.setPipeline(T),oe.forEach((e,t)=>{i.setBindGroup(0,e),i.dispatchWorkgroupsIndirect(z,(M+t)*12)}),a([x,S],q.settle[r]),i.end()},async read(){let e=Math.ceil(s*4/256)*256,n=new Uint8Array(s*c*4*Fi),r=t.createCommandEncoder({label:`dry colour read`}),i=Array.from({length:Fi},(n,i)=>{let a=t.createBuffer({label:`dry colour read`,size:e*c,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});return r.copyTextureToBuffer({texture:u,origin:[0,0,i]},{buffer:a,bytesPerRow:e,rowsPerImage:c},[s,c,1]),a});t.queue.submit([r.finish()]);for(let[t,r]of i.entries()){await r.mapAsync(GPUMapMode.READ);let i=new Uint8Array(r.getMappedRange());for(let r=0;r<c;r+=1)n.set(i.subarray(r*e,r*e+s*4),(t*c+r)*s*4);r.destroy()}return{widthTexels:s,heightTexels:c,bytes:n}},write(e){if(e.widthTexels!==s||e.heightTexels!==c||e.bytes.length!==s*c*4*Fi)throw Error(`a dry colour of another sheet's size`);t.queue.writeTexture({texture:u},e.bytes,{bytesPerRow:s*4,rowsPerImage:c},[s,c,Fi]);let n=t.createCommandEncoder({label:`dry mips`}),r=n.beginComputePass({label:`dry mips`});r.setPipeline(E),K.forEach((e,t)=>{r.setBindGroup(0,e),r.dispatchWorkgroups(Math.ceil((s>>t+1)/8),Math.ceil((c>>t+1)/8))}),r.end(),t.queue.submit([n.finish()]),d=!0},destroy(){u.destroy();for(let e of[...re,P,F,I,L,R,z,B])e.destroy()}}}var Li=`// The paint over a ground at a point of the sheet: what the picture
// (render.wgsl) and the fold of dry paint into the paper's colour
// (pigment/dryPaint/foldBake.wgsl) both draw, by the same functions, so that
// folding changes nothing to see. Prepended to each. The colour is
// Kubelka-Munk (colour/km.ts, whose WGSL copy km.wgsl comes before this).

struct View {
  targetSizePx: vec2f, // the part of the texture being drawn into
  originPx: vec2f,     // the paper's top-left corner, in target pixels
  pxPerMm: f32,
  cellMm: f32,
  paperSizeMm: vec2f,
  cells: vec2u,        // nx, ny
  topLayerMm: f32,      // water the paper's top layer of fibres holds, the one you see
  pigmentCount: u32,    // 0 when the stack has no pigment
  fieldView: u32,       // 0 the paint; 1-6 one field (fieldViews in paper.ts)
  fullAt: f32,          // the field value drawn brightest
  grainPlateauMm: f32,  // the grain's highest point above its mean
  glazed: f32,          // 1 on a glaze (no porous layer): porcelain white
  sheen: f32,           // 1: the sheen look, the sheet seen across against a window
  taps: u32,            // far: the points shaded across a pixel, taps x taps
  grainLevel: f32,      // far: the level of grainMips whose texels are a tap wide
  edgedApart: u32,      // 1: tiles where paint ends are drawn by the \`edged\` pipeline
  paperCapacityMm: f32, // water the paper holds through its whole thickness
};

@group(0) @binding(0) var<uniform> view: View;
// The cells' paper water (r), the share a dry brush touched (g), the water's
// edge (b: edgeOf) and the surface water's level (a), gathered by
// renderCells.wgsl: read with textureLoad.
@group(0) @binding(2) var cellsTex: texture_2d<f32>;
// Pigment k of cell c at c * count + k, live: on the paper (evenly, following
// the pits, and on the peaks a dry brush touched), in it, and in the water
// (the picture's). A stage is promised only 8 storage buffers.
@group(0) @binding(4) var<storage, read> depositedGPerM2: array<f32>;
@group(0) @binding(5) var<storage, read> paperGPerM2: array<f32>;
// Each pigment's K and S per band, m²/g, pigment k's band vector v at
// k * bandVecs + v; the bands to linear sRGB, row c
// at c * bandVecs + v (colour/optics.ts, colourUniform). bandVecs is set
// ahead of this file (paper.ts), as are pigmentCount and maxPigments
// (pigment/palette.ts).
const massVecs = maxPigments / 4u; // four pigments to a vector
struct Colour {
  K: array<vec4f, maxPigments * bandVecs>,
  S: array<vec4f, maxPigments * bandVecs>,
  toSrgb: array<vec4f, 3u * bandVecs>,
  grainArea: array<vec4f, massVecs>,  // a gram's shadow, m²/g, pigment k at [k / 4][k % 4]
  grainShare: array<vec4f, massVecs>, // that times the light it sends back dried (km.ts)
  flocGPerM2: array<vec4f, massVecs>, // one floc's deposit on a texel of the grain
};
@group(0) @binding(6) var<uniform> colour: Colour;
// The grain, a periodic tile (grainTexture in grain/grain.ts). r: the height
// in place (g is renderCells.wgsl's). A texture read with textureLoad, not two more
// storage buffers.
@group(0) @binding(8) var grainMm: texture_2d<f32>;
@group(0) @binding(9) var<storage, read> pitGPerM2: array<f32>;
@group(0) @binding(10) var<storage, read> peakGPerM2: array<f32>; // per touched area
// A dry brush's reach, mm, at each texel of the grain: texel (a, b) of cell c
// at c * side² + b * side + a, side the texels along a cell.
@group(0) @binding(14) var<storage, read> touchReachMm: array<f32>;

@group(0) @binding(11) var grainMips: texture_2d<f32>; // grainMips.wgsl
@group(0) @binding(12) var smoothly: sampler;          // linear, repeating

// Each layer's paint, g/m² (the fibres', the settled): inside its edge, past
// it, and in the cell itself (paintEdges.wgsl).
@group(0) @binding(15) var insideTex: texture_2d<f32>;
@group(0) @binding(16) var outsideTex: texture_2d<f32>;
@group(0) @binding(17) var totalsTex: texture_2d<f32>;
@group(0) @binding(18) var flocMips: texture_2d<f32>; // grainMips.wgsl
// Bit k: the cell holds pigment k, in any layer or afloat (paintEdges.wgsl).
@group(0) @binding(19) var paintsTex: texture_2d<u32>;

override far: bool = false;
// Draws the tiles where a layer of paint ends inside its cells; without it,
// the others. Finding the edge in every pixel costs as much as a third of the
// picture, and few tiles hold one.
override edged: bool = false;
// The fold draws a part of each cell's paint (drawPart), and over the wet
// sheet too, in the same sums.
override folding: bool = false;
var<private> overWet: Bands;

const grainTileTexels = 512;       // grainTileTexels in grain/grain.ts

// The four cells around a point and its weights between their centres.
struct Bilinear {
  i00: u32,
  i10: u32,
  i01: u32,
  i11: u32,
  f: vec2f,
};

fn bilinear(mm: vec2f) -> Bilinear {
  let g = mm / view.cellMm - 0.5;
  let base = floor(g);
  let last = vec2i(view.cells) - 1;
  let c0 = clamp(vec2i(base), vec2i(0), last);
  let c1 = clamp(vec2i(base) + 1, vec2i(0), last);
  let nx = view.cells.x;
  var b: Bilinear;
  b.i00 = u32(c0.y) * nx + u32(c0.x);
  b.i10 = u32(c0.y) * nx + u32(c1.x);
  b.i01 = u32(c1.y) * nx + u32(c0.x);
  b.i11 = u32(c1.y) * nx + u32(c1.x);
  b.f = g - base;
  return b;
}

// Cell i's values in cellsTex.
fn cellOf(i: u32) -> vec4f {
  return textureLoad(cellsTex, vec2u(i % view.cells.x, i / view.cells.x), 0);
}

// The four cells' values, read once a point: each vector one value of all
// four, in the order i00, i10, i01, i11.
struct CellValues {
  paperWaterMm: vec4f,
  touchedShare: vec4f,
  edge: vec4f, // how far inside the water's edge each is
  levelMm: vec4f,
};
fn cellsAround(b: Bilinear) -> CellValues {
  let t = transpose(mat4x4f(cellOf(b.i00), cellOf(b.i10), cellOf(b.i01), cellOf(b.i11)));
  return CellValues(t[0], t[1], t[2], t[3]);
}

fn mixed(v: vec4f, f: vec2f) -> f32 {
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}

// The grain's height at a point: the tile, wrapped, between texel centres.
fn grainTexel(t: vec2i) -> f32 {
  let w = vec2u(t & vec2i(grainTileTexels - 1));
  return textureLoad(grainMm, w, 0).r;
}

fn grainAt(mm: vec2f) -> f32 {
  let g = mm / grainTexelMm - 0.5;
  let base = floor(g);
  let f = g - base;
  let t = vec2i(base);
  let top = mix(grainTexel(t), grainTexel(t + vec2i(1, 0)), f.x);
  let bottom = mix(grainTexel(t + vec2i(0, 1)), grainTexel(t + vec2i(1, 1)), f.x);
  return mix(top, bottom, f.y);
}

// The length the grain's slope is taken over: the pixel's footprint, never
// finer than a texel (a grain finer than a pixel, hot press at this size,
// averages out as it does to the eye).
fn grainStepMm() -> f32 {
  return max(grainTexelMm, 1.0 / view.pxPerMm);
}

fn grainSlope(mm: vec2f) -> vec2f {
  let e = grainStepMm();
  return vec2f(
    grainAt(mm + vec2f(e, 0.0)) - grainAt(mm - vec2f(e, 0.0)),
    grainAt(mm + vec2f(0.0, e)) - grainAt(mm - vec2f(0.0, e)),
  ) / (2.0 * e);
}

// The grain at a point: its heights (the second only when far), the light its
// relief catches, and half the height it climbs across the point, which
// softens the peaks' edge.
struct Grain {
  heightMm: vec2f,
  light: f32,
  softMm: f32,
};

fn grainHere(mm: vec2f) -> Grain {
  var g: Grain;
  if (far) {
    let uv = mm / (f32(grainTileTexels) * grainTexelMm);
    let mean = textureSampleLevel(grainMips, smoothly, uv, view.grainLevel);
    g.heightMm = vec2f(mean.r + mean.g, mean.r - mean.g);
    g.light = pow(mean.b, 2.4);
    g.softMm = max(sqrt(3.0) * mean.g, 1e-5); // the range of heights spread evenly
  } else {
    let slope = grainSlope(mm);
    g.heightMm = vec2f(grainAt(mm));
    g.light = grainLight(slope, normalize(lightDir));
    g.softMm = max(0.5 * grainStepMm() * length(slope), 1e-5);
  }
  return g;
}

// A dry brush's reach at a texel of the grain.
fn reachTexel(t: vec2i) -> f32 {
  let side = u32(round(view.cellMm / grainTexelMm));
  let at = vec2u(clamp(t, vec2i(0), vec2i(view.cells * side) - 1));
  let cell = at / side;
  let within = at % side;
  return touchReachMm[(cell.y * view.cells.x + cell.x) * side * side + within.y * side + within.x];
}

fn coverageOf(reachMm: f32, heightMm: f32, softMm: f32) -> f32 {
  if (reachMm <= 0.0) { return 0.0; }
  return smoothstep(-softMm, softMm, heightMm - (view.grainPlateauMm - reachMm));
}

// How much of a point a dry brush's deposit covers: all of it where the grain
// stands at or above the plateau less the reach, taken between the texels'
// centres. 0 where no dry brush has been. Far, a point is a tap over more
// than a texel: the mean of four texels across it.
// guess: display, the edge is softened over the height the grain climbs in
// one step of its slope (a texel, or a pixel when that is wider), so it does
// not alias.
fn peakCoverage(mm: vec2f, weights: vec4f, heightMm: f32, softMm: f32) -> f32 {
  if (all(weights == vec4f(0.0))) { return 0.0; }
  if (far) {
    let quarterMm = 0.25 / (view.pxPerMm * f32(view.taps));
    var sum = 0.0;
    for (var s = 0u; s < 4u; s += 1u) {
      let off = quarterMm * (2.0 * vec2f(f32(s & 1u), f32(s >> 1u)) - 1.0);
      sum += coverageOf(reachTexel(vec2i(floor((mm + off) / grainTexelMm))), heightMm, softMm);
    }
    return sum / 4.0;
  }
  let g = mm / grainTexelMm - 0.5;
  let t = vec2i(floor(g));
  let f = g - floor(g);
  let reachMm = mix(
    mix(reachTexel(t), reachTexel(t + vec2i(1, 0)), f.x),
    mix(reachTexel(t + vec2i(0, 1)), reachTexel(t + vec2i(1, 1)), f.x),
    f.y,
  );
  return coverageOf(reachMm, heightMm, softMm);
}

// The weights of the four cells for the peak deposit's density: between the
// cells that have one, so it keeps its strength up to the mark's edge.
fn peakWeights(b: Bilinear, around: CellValues) -> vec4f {
  let has = select(vec4f(0.0), bilinearWeights(b), around.touchedShare > vec4f(0.0));
  let sum = dot(has, vec4f(1.0));
  if (sum <= 0.0) { return vec4f(0.0); }
  return has / sum;
}

// How much of a cell's pit deposit lies at a point, against its mean: the
// depth of the point below the sheet's plateau over the sheet's mean depth
// below it (the grain has zero mean, so that is the plateau's height). The
// cells' values are a mass per cell area; one weight for the whole sheet, not
// one per cell, so no cell's edge shows. 1 on a flat grain.
fn pitWeight(heightMm: f32) -> f32 {
  if (view.grainPlateauMm <= 0.0) { return 1.0; }
  return max(view.grainPlateauMm - heightMm, 0.0) / view.grainPlateauMm;
}

// A field's pigment k at a point, between the cells' centres.
fn between(b: Bilinear, top: vec2f, bottom: vec2f) -> f32 {
  return mix(mix(top.x, top.y, b.f.x), mix(bottom.x, bottom.y, b.f.x), b.f.y);
}

// Reflectance per band.
alias Bands = array<vec4f, bandVecs>;

// A layer's paint, summed as its pigments are read: what each band needs of
// them, and not a list of masses, which cost a quarter of the picture once it
// held nine (T39).
struct Paint {
  K: Bands,
  S: Bands,
  clumped: Bands, // 2 K m v: see layerOver
  area: f32,      // of its grains, and that times the light they send back dried
  share: f32,
  mass: f32,
};

// \`inside\`: the mass's relative variance inside the point (addFlocked).
fn addPaint(layer: ptr<function, Paint>, k: u32, massGPerM2: f32, inside: f32) {
  if (massGPerM2 <= 0.0) { return; }
  (*layer).mass += massGPerM2;
  (*layer).area += massGPerM2 * colour.grainArea[k / 4u][k % 4u];
  (*layer).share += massGPerM2 * colour.grainShare[k / 4u][k % 4u];
  for (var v = 0u; v < bandVecs; v += 1u) {
    let K = massGPerM2 * colour.K[k * bandVecs + v];
    (*layer).K[v] += K;
    (*layer).S[v] += massGPerM2 * colour.S[k * bandVecs + v];
    if (far) { (*layer).clumped[v] += 2.0 * inside * K; }
  }
}

// The grain of a deposit (T34). It is made of flocs, and they land at random,
// so on a texel of the grain that holds N of them on average their number
// varies by 1 / √N of it. The fields hold the average; the picture draws the
// variation, from N and a pattern fixed to the paper. One formula for every
// pigment: its floc's size and what lies here give N. It is 10^5 and more of
// quinacridone's, whose wash stays even, tens of ultramarine's, a few of Lunar
// Black's. Synthetic: which texel holds more is the pattern's, not the
// simulation's, and two strokes at one place share it.
//
// How the mass varies: Wilson and Hilferty's cube of a normal deviate, a
// gamma of mean 1 and variance 1 / N, so over any patch the paint is the
// field's. Drawn smaller than a texel a pixel, the pattern comes averaged, and
// what varies inside the point is left to layerOver.
struct Flocs {
  pattern: vec4f,   // four patterns, each pigment one of them
  seen: f32,        // the share of their variance between points; the rest is inside one
};
// guess: display. Fewer than a quarter of a floc a texel is drawn as a
// quarter: the cube keeps the mean only down to about there (5 % under).
const fewestFlocs = 0.25;

fn flocsAt(mm: vec2f) -> Flocs {
  let tileMm = f32(grainTileTexels) * grainTexelMm;
  if (!far) { return Flocs(textureSampleLevel(flocMips, smoothly, mm / tileMm, 0.0), 1.0); }
  // Four taps across the point: one between four texels would show less
  // variation than one on a texel, and the two beat against the pixels.
  let tapMm = 1.0 / (view.pxPerMm * f32(view.taps));
  let level = max(log2(tapMm / grainTexelMm), 0.0);
  var sum = vec4f(0.0);
  for (var s = 0u; s < 4u; s += 1u) {
    let off = 0.25 * tapMm * (2.0 * vec2f(f32(s & 1u), f32(s >> 1u)) - 1.0);
    sum += textureSampleLevel(flocMips, smoothly, (mm + off) / tileMm, level);
  }
  // The taps keep 0.3 of a texel's variance, the mean over where they fall.
  return Flocs(0.25 * sum / sqrt(0.3), exp2(-2.0 * level));
}

// Adds a pigment's mass with its flocs' grain.
fn addFlocked(layer: ptr<function, Paint>, k: u32, massGPerM2: f32, flocs: Flocs) {
  if (massGPerM2 <= 0.0) { return; }
  let variance = min(colour.flocGPerM2[k / 4u][k % 4u] / massGPerM2, 1.0 / fewestFlocs);
  let x = flocs.pattern[(k + k / 4u) % 4u];
  let root = max(1.0 - variance * flocs.seen / 9.0 + sqrt(variance) / 3.0 * x, 0.0);
  addPaint(layer, k, massGPerM2 * root * root * root, variance * (1.0 - flocs.seen));
}

// A layer over what lies under it, band vector by band vector. A layer with
// no pigment changes nothing and is skipped. Clumped paint, far, hides less
// than as much spread evenly: light crossing it twice comes back as the mean
// of e^(-2 K m) over the gamma, (1 + 2 K m v)^(-1 / v), v the mass's relative
// variance inside the point, which is K lowered by ln(1 + x) / x with
// x = 2 K m v (\`clumped\`, summed over the pigments).
fn layerOver(layer: ptr<function, Paint>, covers: f32, under: ptr<function, Bands>) {
  if (covers <= 0.0 || (*layer).mass <= 0.0) { return; }
  for (var v = 0u; v < bandVecs; v += 1u) {
    var K = (*layer).K[v];
    if (far) {
      let x = (*layer).clumped[v];
      K *= select(log(1.0 + x) / max(x, vec4f(1e-6)), 1.0 - 0.5 * x, x < vec4f(1e-2));
    }
    let drawnOver = kmOver(K, (*layer).S[v], (*under)[v]);
    if (edged) { (*under)[v] = mix((*under)[v], drawnOver, covers); } else { (*under)[v] = drawnOver; }
  }
}

fn layerOverWet(layer: ptr<function, Paint>, covers: f32) {
  var under = overWet;
  layerOver(layer, covers, &under);
  overWet = under;
}

// The share of white light the dried surface sends back, a layer further up.
fn surfaceOver(layer: ptr<function, Paint>, covers: f32, below: f32) -> f32 {
  return mix(below, driedSurface(below, (*layer).area, (*layer).share), covers);
}

// The paint's edges, finer than the cells (T30; paintEdges.wgsl finds them).
// A layer's share of a cell is (its paint - what lies past the edge) / (the
// paint inside - past). Between the cells' centres its edge is the line where
// that share is a half, as the water's is (waterAt); within it the paint is
// drawn as strong as it is inside, past it as what lies there.
//
// How a layer is drawn at a point: what each of the four cells' masses
// weighs, and what each of the cells past its edge does; and how much of the
// point the layer covers.
struct Drawn {
  weights: vec4f,
  covers: f32,
  pastWeights: vec4f,
  pastCells: vec4u,
};

struct Layers {
  fibres: Drawn,
  settled: Drawn,
};

fn cellAt(i: u32) -> vec2u { return vec2u(i % view.cells.x, i / view.cells.x); }

fn bilinearWeights(b: Bilinear) -> vec4f {
  return vec4f((1.0 - b.f.x) * (1.0 - b.f.y), b.f.x * (1.0 - b.f.y), (1.0 - b.f.x) * b.f.y, b.f.x * b.f.y);
}

// Without an edge in the tile: the plain interpolation, all over the point.
fn layersAt(b: Bilinear) -> Layers {
  let w = bilinearWeights(b);
  let i = vec4u(b.i00, b.i10, b.i01, b.i11);
  let plain = Drawn(w, 1.0, vec4f(0.0), i);
  if (!edged) { return Layers(plain, plain); }
  let inside = transpose(mat4x4f(
    textureLoad(insideTex, cellAt(i.x), 0), textureLoad(insideTex, cellAt(i.y), 0),
    textureLoad(insideTex, cellAt(i.z), 0), textureLoad(insideTex, cellAt(i.w), 0),
  ));
  if (all(max(inside[0], inside[1]) <= vec4f(0.0))) { return Layers(plain, plain); }
  let outside = transpose(mat4x4f(
    textureLoad(outsideTex, cellAt(i.x), 0), textureLoad(outsideTex, cellAt(i.y), 0),
    textureLoad(outsideTex, cellAt(i.z), 0), textureLoad(outsideTex, cellAt(i.w), 0),
  ));
  let totals = transpose(mat4x4f(
    textureLoad(totalsTex, cellAt(i.x), 0), textureLoad(totalsTex, cellAt(i.y), 0),
    textureLoad(totalsTex, cellAt(i.z), 0), textureLoad(totalsTex, cellAt(i.w), 0),
  ));
  return Layers(
    drawnAt(b, w, totals[0], inside[0], outside[0], outside[2]),
    drawnAt(b, w, totals[1], inside[1], outside[1], outside[3]),
  );
}

// guess: display, where the numbers below are.
fn drawnAt(b: Bilinear, w: vec4f, t: vec4f, inside: vec4f, outside: vec4f, past: vec4f) -> Drawn {
  let i = vec4u(b.i00, b.i10, b.i01, b.i11);
  let edged = select(vec4f(0.0), w, inside > vec4f(0.0));
  let sum = dot(edged, vec4f(1.0));
  if (sum <= 0.0) { return Drawn(w, 1.0, vec4f(0.0), i); }
  let full = dot(edged, inside) / sum;
  let bare = dot(edged, outside) / sum;
  let share = clamp((t - bare) / max(full - bare, 1e-6), vec4f(0.0), vec4f(1.0));
  let slope = vec2f(mix(share.y - share.x, share.w - share.z, b.f.y), mix(share.z - share.x, share.w - share.y, b.f.x)) / view.cellMm;
  let pixelMm = 1.0 / (view.pxPerMm * f32(select(1u, view.taps, far)));
  let mean = dot(w, share);
  // Over the width of one drawn point, so the line is smooth.
  let covered = clamp(0.5 + (mean - 0.5) / max(length(slope) * pixelMm, 1e-4), 0.0, 1.0);
  // Towards a cell whose paint bleeds, the plain interpolation again.
  let soft = min(2.0 * dot(w, select(vec4f(0.0), vec4f(1.0), inside < vec4f(0.0))), 1.0);
  let here = w / max(mean, 1e-6);
  let without = w * (1.0 - share);
  let d = vec4i(select(vec4f(4.0), past, inside > vec4f(0.0)));
  let pastCells = vec4u(vec4i(i) + (d / 3 - 1) * i32(view.cells.x) + d % 3 - 1);
  // On bare paper the layer covers a part of the point; over a glaze the
  // paint changes strength there, and no paper shows between the two.
  if (covered > 0.0 && bare < 0.02 * full) { return Drawn(mix(here, w, soft), mix(covered, 1.0, soft), vec4f(0.0), i); }
  let there = (1.0 - covered) / max(1.0 - mean, 1e-6) - covered / max(mean, 1e-6);
  return Drawn(mix(here * covered, w, soft), 1.0, without * there * (1.0 - soft), pastCells);
}

// What the heights of the grain at a point share: the cells round it, and how
// the layers lie on them.
struct Here {
  b: Bilinear,
  peakWeights: vec4f,
  layers: Layers,
  flocs: Flocs,
  paints: u32, // bit k: pigment k lies in one of the cells read here
  part: vec4f, // folding: the share of each cell's paint to draw
};

fn paintsIn(cells: vec4u) -> u32 {
  return textureLoad(paintsTex, cellAt(cells.x), 0).r | textureLoad(paintsTex, cellAt(cells.y), 0).r
    | textureLoad(paintsTex, cellAt(cells.z), 0).r | textureLoad(paintsTex, cellAt(cells.w), 0).r;
}

fn paintHere(mm: vec2f, b: Bilinear, around: CellValues) -> Here {
  var here: Here;
  here.b = b;
  here.peakWeights = peakWeights(b, around);
  here.layers = layersAt(b);
  here.flocs = flocsAt(mm);
  here.paints = paintsIn(vec4u(b.i00, b.i10, b.i01, b.i11));
  if (edged) { here.paints |= paintsIn(here.layers.fibres.pastCells) | paintsIn(here.layers.settled.pastCells); }
  here.part = vec4f(1.0);
  return here;
}

// Only the share \`part\` of each cell's paint is drawn (the cells past an
// edge by the mean of the four's).
fn drawPart(here: ptr<function, Here>, part: vec4f) {
  (*here).part = part;
  let mean = dot(bilinearWeights((*here).b), part);
  (*here).peakWeights *= part;
  (*here).layers.fibres.weights *= part;
  (*here).layers.fibres.pastWeights *= mean;
  (*here).layers.settled.weights *= part;
  (*here).layers.settled.pastWeights *= mean;
}

// The live paint on the paper over the ground r, per band: the stain in the
// fibres; what has settled (evenly, in the pits by the pit weight here); on
// the peaks, a dry brush's, by its coverage here. \`surface\`: the white light
// the dried surface sends back, a layer further up; what lies in the fibres
// has no grains at the surface.
//
// For one height of the grain. A layer's sums are 39 numbers, so a far point
// reads its paint again for its second height and does not carry both heights'
// sums at once. And each layer goes over the paints that are there, by the
// bits of \`paints\`, not over the palette.
fn paintOn(here: ptr<function, Here>, onPeaks: f32, inPits: f32, r: ptr<function, Bands>, surface: ptr<function, f32>) {
  const n = pigmentCount;
  let cells = vec4u((*here).b.i00, (*here).b.i10, (*here).b.i01, (*here).b.i11);
  let paints = (*here).paints;
  if (paints == 0u) { return; }
  let flocs = (*here).flocs;

  let inFibres = (*here).layers.fibres;
  var fibres: Paint;
  for (var left = paints; left != 0u; left &= left - 1u) {
    let k = firstTrailingBit(left);
    let j = cells * n + k;
    var stain = dot(inFibres.weights, vec4f(paperGPerM2[j.x], paperGPerM2[j.y], paperGPerM2[j.z], paperGPerM2[j.w]));
    if (edged && any(inFibres.pastWeights != vec4f(0.0))) {
      let p = inFibres.pastCells * n + k;
      stain += dot(inFibres.pastWeights, vec4f(paperGPerM2[p.x], paperGPerM2[p.y], paperGPerM2[p.z], paperGPerM2[p.w]));
    }
    addPaint(&fibres, k, stain, 0.0);
  }
  layerOver(&fibres, inFibres.covers, r);
  if (folding) { layerOverWet(&fibres, inFibres.covers); }

  let top = (*here).layers.settled;
  var settled: Paint;
  for (var left = paints; left != 0u; left &= left - 1u) {
    let k = firstTrailingBit(left);
    let j = cells * n + k;
    var even = dot(top.weights, vec4f(depositedGPerM2[j.x], depositedGPerM2[j.y], depositedGPerM2[j.z], depositedGPerM2[j.w]));
    var pit = dot(top.weights, vec4f(pitGPerM2[j.x], pitGPerM2[j.y], pitGPerM2[j.z], pitGPerM2[j.w]));
    if (edged && any(top.pastWeights != vec4f(0.0))) {
      let p = top.pastCells * n + k;
      even += dot(top.pastWeights, vec4f(depositedGPerM2[p.x], depositedGPerM2[p.y], depositedGPerM2[p.z], depositedGPerM2[p.w]));
      pit += dot(top.pastWeights, vec4f(pitGPerM2[p.x], pitGPerM2[p.y], pitGPerM2[p.z], pitGPerM2[p.w]));
    }
    addFlocked(&settled, k, even + inPits * pit, flocs);
  }
  layerOver(&settled, top.covers, r);
  if (folding) { layerOverWet(&settled, top.covers); }
  *surface = surfaceOver(&settled, top.covers, *surface);

  let peakWeights = (*here).peakWeights * onPeaks;
  if (any(peakWeights > vec4f(0.0))) {
    var peaks: Paint;
    for (var left = paints; left != 0u; left &= left - 1u) {
      let k = firstTrailingBit(left);
      let j = cells * n + k;
      addFlocked(&peaks, k, dot(peakWeights, vec4f(peakGPerM2[j.x], peakGPerM2[j.y], peakGPerM2[j.z], peakGPerM2[j.w])), flocs);
    }
    layerOver(&peaks, 1.0, r);
    if (folding) { layerOverWet(&peaks, 1.0); }
    *surface = surfaceOver(&peaks, 1.0, *surface);
  }
}
`,Ri=`// Draws the sheet, or a part of it, into a texture: paper inside its rectangle, the desk
// around it lit by its grain, the pigment (a dry brush's on the peaks it reached), and
// standing water where its level is above the grain, shaded by its depth and slope. Colours are written already sRGB-encoded
// (the canvas format is a plain unorm one).
//
// Two pipelines (decision 29). At the sheet's set resolution, 8 px/mm, a
// pixel is a texel of the grain: an export, and the view zoomed in. \`far\`,
// the view zoomed out, a pixel covers several texels: the grain comes
// averaged over them (grainMips.wgsl) as its mean height and spread, and the
// paint is drawn at two heights, the mean plus and minus the spread, whose
// colours are averaged (a two-point quadrature: exact to the second moment).
// So the pits' dark grains weigh in the mean as they do at 8 px/mm, and
// nothing is skipped that would shimmer.
//
// The paint's colour is Kubelka-Munk: the live paint over the dry colour (paint.wgsl, prepended). The rest
// is a display, not physics: every other constant here is a \`guess: display\`
// choice made so the water reads clearly.

@group(0) @binding(1) var<storage, read> surfaceWaterMm: array<f32>;
// In the water. The air's humidity, for its field view, is bound in place of
// the surface water (paper.ts); fields read one value a cell come in cellsTex.
@group(0) @binding(3) var<storage, read> suspendedGPerM2: array<f32>;
// The paper and the dry paint on it, per texel of the grain, with its mips
// (pigment/dryPaint/foldStore.wgsl, which writes it).
@group(0) @binding(7) var dryTex: texture_2d_array<f32>;
@group(0) @binding(13) var<storage, read> tilesDrawn: array<u32>; // the vertex stage's

// The heights of the grain a point is drawn at: one, or two when far.
override heights: u32 = 1u;

// The tiles of 16 x 16 cells, a quad each (a strip of four corners), those
// renderCells.wgsl marks to draw. Beside a tile not drawn a quad grows by a
// cell and a pixel: the colour there is taken between the two tiles' cells.
// Two tiles drawn side by side share their edge, so no pixel is drawn twice
// or missed.
const tileSide = 16u;

fn drawn(tile: vec2i) -> bool {
  let tiles = vec2i((view.cells + tileSide - 1u) / tileSide);
  if (any(tile < vec2i(0)) || any(tile >= tiles)) { return false; }
  return tilesDrawn[u32(tile.y * tiles.x + tile.x)] != 0u;
}

// Whether paint ends inside this tile or one beside it, whose cells a point
// near its border reads too.
fn holdsEdge(tile: vec2i) -> bool {
  let tiles = vec2i((view.cells + tileSide - 1u) / tileSide);
  for (var b = max(tile.y - 1, 0); b <= min(tile.y + 1, tiles.y - 1); b += 1) {
    for (var a = max(tile.x - 1, 0); a <= min(tile.x + 1, tiles.x - 1); a += 1) {
      if (tilesDrawn[u32(3 * tiles.x * tiles.y + b * tiles.x + a)] != 0u) { return true; }
    }
  }
  return false;
}

@vertex
fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) t: u32) -> @builtin(position) vec4f {
  let across = (view.cells.x + tileSide - 1u) / tileSide;
  let tile = vec2i(vec2u(t % across, t / across));
  let mine = edged == (view.edgedApart == 1u && holdsEdge(tile));
  if (!drawn(tile) || !mine) { return vec4f(0.0, 0.0, 0.0, 1.0); } // no area
  let corner = vec2i(vec2u(v & 1u, v >> 1u));
  let out = 2 * corner - 1; // which way is out of the tile here
  let beside = vec2<bool>(drawn(tile + vec2i(out.x, 0)), drawn(tile + vec2i(0, out.y)));
  let growMm = view.cellMm + 1.0 / view.pxPerMm;
  let mm = vec2f((tile + corner) * i32(tileSide)) * view.cellMm
    + select(vec2f(out) * growMm, vec2f(0.0), beside);
  let at = (mm * view.pxPerMm + view.originPx) / view.targetSizePx;
  return vec4f(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}

const deskColour = vec3f(0.23, 0.22, 0.21);  // guess: display, a dark board
const waterTint = vec3f(0.80, 0.87, 0.95);   // guess: display, deep water reads cool
const tintDepthMm = 0.6;                      // guess: display, depth at which the tint is 63 % in
// The sheet under the live paint: its reflectance with the paper wet (1) to
// dry (0), and the dried surface's white light.
struct Dry { reflected: Bands, darkens: f32, surface: f32 };
fn dryAt(mm: vec2f) -> Dry {
  let level = select(0.0, view.grainLevel, far);
  let half = 0.5 * exp2(ceil(level)) / vec2f(textureDimensions(dryTex));
  let uv = clamp(mm / view.paperSizeMm, min(half, vec2f(0.5)), max(1.0 - half, vec2f(0.5)));
  var dry: Dry;
  for (var v = 0u; v < bandVecs; v += 1u) {
    let root = textureSampleLevel(dryTex, smoothly, uv, v, level);
    dry.reflected[v] = root * root;
  }
  let rest = textureSampleLevel(dryTex, smoothly, uv, bandVecs, level);
  dry.surface = rest.r;
  dry.darkens = rest.g;
  return dry;
}

fn surfaceAt(mm: vec2f) -> f32 {
  let b = bilinear(mm);
  let top = mix(surfaceWaterMm[b.i00], surfaceWaterMm[b.i10], b.f.x);
  let bottom = mix(surfaceWaterMm[b.i01], surfaceWaterMm[b.i11], b.f.x);
  return mix(top, bottom, b.f.y);
}

// The standing water at a point: its level there, the cell's mean depth, and
// the slope of its surface.
struct Water {
  levelMm: f32,     // between the centres of the wet cells; far below any grain when dry all around
  inside: f32,      // 1 inside the water's edge, 0 past it
  meanDepthMm: f32, // the cells' water, a volume per area
  slope: vec2f,
};

fn waterAt(b: Bilinear, around: CellValues) -> Water {
  let h = vec4f(surfaceWaterMm[b.i00], surfaceWaterMm[b.i10], surfaceWaterMm[b.i01], surfaceWaterMm[b.i11]);
  var water: Water;
  water.levelMm = -1e9;
  if (all(h <= vec4f(0.0))) { return water; } // dry all around: no level to find
  let z = around.levelMm;
  // The edge: where the cells' values (edgeOf in renderCells.wgsl), taken
  // between their centres, pass a half. Drawn a pixel soft.
  let e = around.edge - 0.5;
  let across = vec2f(mix(e.y - e.x, e.w - e.z, b.f.y), mix(e.z - e.x, e.w - e.y, b.f.x)) / view.cellMm;
  let pixelMm = 1.0 / (view.pxPerMm * f32(select(1u, view.taps, far)));
  let at = mix(mix(e.x, e.y, b.f.x), mix(e.z, e.w, b.f.x), b.f.y);
  water.inside = clamp(0.5 + at / max(length(across) * pixelMm, 1e-4), 0.0, 1.0);
  // The level goes on flat from the wet cells to the edge.
  let w = select(vec4f(0.0), vec4f((1.0 - b.f.x) * (1.0 - b.f.y), b.f.x * (1.0 - b.f.y), (1.0 - b.f.x) * b.f.y, b.f.x * b.f.y), h > vec4f(0.0));
  water.levelMm = dot(w, z) / max(dot(w, vec4f(1.0)), 1e-6);
  water.meanDepthMm = mix(mix(h.x, h.y, b.f.x), mix(h.z, h.w, b.f.x), b.f.y);
  water.slope = vec2f(mix(z.y - z.x, z.w - z.z, b.f.y), mix(z.z - z.x, z.w - z.y, b.f.x)) / view.cellMm;
  return water;
}

// The pigment in the water, over the paint on the paper: \`column\` is the depth
// at this point over the cells' mean depth.
fn afloatOver(here: ptr<function, Here>, column: f32, r: ptr<function, Bands>) {
  if (column <= 0.0) { return; }
  let cells = vec4u((*here).b.i00, (*here).b.i10, (*here).b.i01, (*here).b.i11);
  let w = bilinearWeights((*here).b);
  var water: Paint;
  for (var left = (*here).paints; left != 0u; left &= left - 1u) {
    let k = firstTrailingBit(left);
    let j = cells * pigmentCount + k;
    addPaint(&water, k, column * dot(w, vec4f(suspendedGPerM2[j.x], suspendedGPerM2[j.y], suspendedGPerM2[j.z], suspendedGPerM2[j.w])), 0.0);
  }
  layerOver(&water, 1.0, r);
}

// Bands to linear sRGB.
fn bandsToLinear(r: Bands) -> vec3f {
  var rgb = vec3f(0.0);
  for (var v = 0u; v < bandVecs; v += 1u) {
    rgb += vec3f(
      dot(colour.toSrgb[v], r[v]),
      dot(colour.toSrgb[bandVecs + v], r[v]),
      dot(colour.toSrgb[2u * bandVecs + v], r[v]),
    );
  }
  return rgb;
}

// One field's value at a point; pigment fields summed over pigments.
fn fieldAt(mm: vec2f) -> f32 {
  // View 6, the air's humidity, arrives in the surface water's binding.
  if (view.fieldView == 1u || view.fieldView == 6u || view.fieldView == 7u) { return surfaceAt(mm); }
  if (view.fieldView == 2u) { return mixed(cellsAround(bilinear(mm)).paperWaterMm, bilinear(mm).f); }
  let b = bilinear(mm);
  let peakW = peakWeights(b, cellsAround(b));
  let grain = grainHere(mm);
  var total = vec4f(0.0);
  var peaks = 0.0;
  for (var k = 0u; k < view.pigmentCount; k += 1u) {
    let i = vec4u(b.i00, b.i10, b.i01, b.i11) * view.pigmentCount + k;
    if (view.fieldView == 3u) { total += vec4f(suspendedGPerM2[i.x], suspendedGPerM2[i.y], suspendedGPerM2[i.z], suspendedGPerM2[i.w]); }
    if (view.fieldView == 4u) { // on the paper: evenly, in the pits, on the peaks
      total += vec4f(depositedGPerM2[i.x], depositedGPerM2[i.y], depositedGPerM2[i.z], depositedGPerM2[i.w]);
      total += vec4f(pitGPerM2[i.x], pitGPerM2[i.y], pitGPerM2[i.z], pitGPerM2[i.w]);
      // Its density where it is drawn, for the share of each cell it covers.
      peaks += peakCoverage(mm, peakW, grain.heightMm.x, grain.softMm)
        * dot(peakW, vec4f(peakGPerM2[i.x], peakGPerM2[i.y], peakGPerM2[i.z], peakGPerM2[i.w]));
    }
    if (view.fieldView == 5u) { total += vec4f(paperGPerM2[i.x], paperGPerM2[i.y], paperGPerM2[i.z], paperGPerM2[i.w]); }
  }
  return peaks + mix(mix(total.x, total.y, b.f.x), mix(total.z, total.w, b.f.x), b.f.y);
}

// guess: display, a ramp from ink through teal to cream, for field views.
fn ramp(t: f32) -> vec3f {
  let ink = vec3f(0.07, 0.08, 0.12);
  let teal = vec3f(0.05, 0.45, 0.5);
  let cream = vec3f(0.98, 0.93, 0.75);
  return select(mix(teal, cream, t * 2.0 - 1.0), mix(ink, teal, t * 2.0), t < 0.5);
}


// What the screen shows at a point of the sheet, sRGB-encoded.
fn shownAt(mm: vec2f) -> vec3f {
  if (view.fieldView != 0u) {
    let t = clamp(sqrt(max(fieldAt(mm), 0.0) / view.fullAt), 0.0, 1.0);
    return encodeSrgb(ramp(t));
  }

  // Standing water is where the cells' level is above the grain at this point:
  // a thin wash leaves the peaks out.
  let b = bilinear(mm);
  let around = cellsAround(b);
  let water = waterAt(b, around);
  let grain = grainHere(mm);
  // How wet the paper looks: how full its top layer of fibres is, the ones you
  // see. The model holds one value through the sheet's thickness. While water
  // stands in the cell, be it only in the pits, the top layer fills first, as the
  // pinning has it (water/params.ts, pinningDepthMm); once it is gone, the
  // thickness has drawn it down and evened it out.
  // guess: display, the 5 micrometres of standing water the change takes.
  let stands = water.inside * smoothstep(0.0, 5e-3, water.meanDepthMm);
  let inPaperMm = mixed(around.paperWaterMm, b.f);
  let saturation = clamp(mix(inPaperMm / view.paperCapacityMm, inPaperMm / view.topLayerMm, stands), 0.0, 1.0);
  // All a cell's water over one of its texels is as many times its mean depth.
  let texelsPerCell = (view.cellMm / grainTexelMm) * (view.cellMm / grainTexelMm);
  // Standing water: a cool tint growing with depth, light and shade from the
  // slope of its surface, and a highlight where the surface faces the light.
  let light = normalize(lightDir);
  let normal = normalize(vec3f(-water.slope, 1.0));
  let shade = clamp(dot(normal, light) / light.z, 0.6, 1.25);
  let halfway = normalize(light + vec3f(0.0, 0.0, 1.0));
  let highlight = pow(max(dot(normal, halfway), 0.0), 80.0);
  var sum = vec3f(0.0);
  let dry = dryAt(mm);
  var here: Here;
  if (view.pigmentCount > 0u) { here = paintHere(mm, b, around); }
  for (var h = 0u; h < heights; h += 1u) {
    let heightMm = grain.heightMm[h];
    let depthMm = water.inside * max(water.levelMm - heightMm, 0.0);
    let wet = smoothstep(0.0, 0.01, depthMm); // standing water here
    let looksWet = max(saturation, wet);
    // Wet paper is darker, as far as it shows through the dry paint on it.
    var reflected = dry.reflected;
    var surface = dry.surface;
    for (var v = 0u; v < bandVecs; v += 1u) { reflected[v] *= mix(1.0, dry.darkens, looksWet); }
    if (view.pigmentCount > 0u) {
      var column = 1.0;
      if (water.meanDepthMm > 0.0) { column = min(depthMm / water.meanDepthMm, texelsPerCell); }
      paintOn(&here, peakCoverage(mm, here.peakWeights, heightMm, grain.softMm), pitWeight(heightMm), &reflected, &surface);
      afloatOver(&here, column, &reflected);
    }
    let white = (1.0 - looksWet) * surface;
    if (white > 0.0) {
      for (var v = 0u; v < bandVecs; v += 1u) { reflected[v] = underSurface(white, reflected[v]); }
    }
    let tint = 1.0 - exp(-depthMm / tintDepthMm);
    var shown = grain.light * bandsToLinear(reflected);
    shown = shown * mix(vec3f(1.0), decodeSrgb(waterTint), tint) * mix(1.0, shade, wet);
    shown += vec3f(0.6 * highlight * wet);
    if (view.sheen > 0.0) {
      // Seen across the sheet against a window, a water surface mirrors it and
      // fibres scatter: standing water glossy, damp paper a dull satin, dry
      // paper matte. The gloss goes as the water thins below the grain.
      // guess: display, all of it.
      let film = smoothstep(0.0, 0.02, depthMm) * wet;
      let satin = 0.15 * saturation * (1.0 - film);
      let gloss = 0.85 * film * (0.75 + 0.25 * shade);
      shown = mix(shown * 0.45, vec3f(0.92, 0.94, 0.97), gloss + satin);
    }
    sum += encodeSrgb(shown);
  }
  return sum / f32(heights);
}

@fragment
fn fs(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  // pixel.xy is the pixel centre in target pixels, y down: the same axes as the paper.
  let mm = (pixel.xy - view.originPx) / view.pxPerMm;
  if (any(mm < vec2f(0.0)) || any(mm >= view.paperSizeMm)) {
    return vec4f(deskColour, 1.0);
  }
  if (!far) { return vec4f(shownAt(mm), 1.0); }
  // Where a pixel is wider than a cell, points closer than the cells.
  var sum = vec3f(0.0);
  for (var b = 0u; b < view.taps; b += 1u) {
    for (var a = 0u; a < view.taps; a += 1u) {
      let offset = (vec2f(f32(a), f32(b)) + 0.5) / f32(view.taps) - 0.5;
      sum += shownAt(clamp(mm + offset / view.pxPerMm, vec2f(0.0), view.paperSizeMm));
    }
  }
  return vec4f(sum / f32(view.taps * view.taps), 1.0);
}
`,zi=`// Before the render, after renderCells.wgsl: where each layer of paint ends
// inside its cells (T30), read from the paint itself. A cell the water
// crossed only in part dries with that part of its neighbours' paint, spread
// in the fields over the whole cell; so its paint against the paint inside
// the edge gives back the share it lies on. The render draws the paint at
// its inside strength up to the line where that share is a half
// (paint.wgsl, layersAt). No field of the simulation is read into more than
// the picture, and none is written.
//
// Two passes over the tiles being drawn: each cell's paint in each layer, and
// which pigments it holds, so a pixel reads those and no others (T39);
// then its edges, against the 3 x 3 cells round it. A layer ends where its
// paint stops: at bare paper, or at the even film of a later glaze. Where it
// goes on falling cell after cell it is a bleed, and stays soft.
//
// The thresholds here are guess: display, set on filmstrips and on the
// dried sheets of docs/summaries/T30-dried-edge.md.

struct Cells { // renderCells.wgsl
  nx: u32,
  ny: u32,
  drawAll: u32,
  dampMm: f32,
  brushFrom: vec2u,
  brushTo: vec2u,
};

@group(0) @binding(0) var<uniform> cells: Cells;
@group(0) @binding(1) var<storage, read_write> tiles: array<u32>; // renderCells.wgsl
// Pigment k of cell c at c * pigmentCount + k, g/m².
@group(0) @binding(2) var<storage, read> paperGPerM2: array<f32>;
@group(0) @binding(3) var<storage, read> depositedGPerM2: array<f32>;
@group(0) @binding(4) var<storage, read> pitGPerM2: array<f32>;
@group(0) @binding(7) var totalsOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var totals: texture_2d<f32>;
@group(0) @binding(9) var insideOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var outsideOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var<storage, read> suspendedGPerM2: array<f32>;
@group(0) @binding(12) var<storage, read> peakGPerM2: array<f32>;
@group(0) @binding(13) var paintsOut: texture_storage_2d<r32uint, write>;

// pigmentCount is set ahead of this file (paper.ts).
const tileSide = 16u;
// A layer may end beside a cell if the least paint round it is under this
// share of the paint inside: the fibres' hold a later stroke's, past the edge.
const edgeAt = vec2f(0.2, 0.1);
// Under this share of the paint inside, there is none.
const bareAt = 0.01;
// Less paint than this is not looked at, g/m²: far too pale to see.
const seenGPerM2 = 1e-4;
// And no more of a pigment than this is not drawn, g/m².
const leastGPerM2 = 1e-6;

var<private> beside: array<vec2f, 9>; // the paint of the cells round this one

// Whether a tile, or one beside it, may hold an edge of paint.
fn mayHoldEdge(tile: vec2u) -> bool {
  let across = (cells.nx + tileSide - 1u) / tileSide;
  let down = (cells.ny + tileSide - 1u) / tileSide;
  for (var b = max(tile.y, 1u) - 1u; b <= min(tile.y + 1u, down - 1u); b += 1u) {
    for (var a = max(tile.x, 1u) - 1u; a <= min(tile.x + 1u, across - 1u); a += 1u) {
      if (tiles[2u * across * down + b * across + a] != 0u) { return true; }
    }
  }
  return false;
}

fn drawn(tile: vec2u) -> bool {
  return tiles[tile.y * ((cells.nx + tileSide - 1u) / tileSide) + tile.x] != 0u;
}

// Each layer's paint, every pigment together: in the fibres, and settled. And
// the cell's pigments, a bit each.
@compute @workgroup_size(16, 16)
fn sumLayers(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) tile: vec3u) {
  if (id.x >= cells.nx || id.y >= cells.ny || !drawn(tile.xy)) { return; }
  let c = id.y * cells.nx + id.x;
  var sum = vec2f(0.0);
  var paints = 0u;
  for (var k = 0u; k < pigmentCount; k += 1u) {
    let i = c * pigmentCount + k;
    let held = vec2f(paperGPerM2[i], depositedGPerM2[i] + pitGPerM2[i]);
    sum += held;
    if (max(max(held.x, held.y), max(suspendedGPerM2[i], peakGPerM2[i])) > leastGPerM2) { paints |= 1u << k; }
  }
  textureStore(paintsOut, id.xy, vec4u(paints));
  if (mayHoldEdge(tile.xy)) { textureStore(totalsOut, id.xy, vec4f(sum, 0.0, 0.0)); }
}

struct Past {
  heldGPerM2: f32, // the layer's paint there, the mean of the cells past the edge
  cell: u32,       // which of them lies straight out, (dy + 1) * 3 + dx + 1; 4, this one, when none
  ends: bool,      // false where the paint goes on falling past there: a bleed
};

// Past the edge of layer l beside this cell.
fn pastEdge(id: vec2u, l: u32, least: f32, inside: f32) -> Past {
  let at = vec2i(id);
  let size = vec2i(vec2u(cells.nx, cells.ny));
  var inward = vec2f(0.0); // towards the paint
  for (var v = 0; v < 9; v += 1) {
    let d = vec2i(v % 3, v / 3) - 1;
    if (any(at + d < vec2i(0)) || any(at + d >= size)) { continue; }
    inward += beside[v][l] * vec2f(d);
  }
  inward /= max(length(inward), 1e-6);
  var past = Past(0.0, 4u, true);
  var count = 0.0;
  var best = -1e9;
  for (var v = 0; v < 9; v += 1) {
    let d = vec2i(v % 3, v / 3) - 1;
    if (any(at + d < vec2i(0)) || any(at + d >= size)) { continue; }
    let there = beside[v][l];
    if (there > edgeAt[l] * inside) { continue; }
    let bare = there <= least + bareAt * inside;
    if (bare) {
      past.heldGPerM2 += there;
      count += 1.0;
    }
    // Straight out, and the emptier of two as straight.
    var out = -dot(vec2f(d), inward) / max(length(vec2f(d)), 1.0) - 2.0 * there / inside;
    if (v == 4) { out = select(-1e8, 1e9, bare); }
    if (out > best) { best = out; past.cell = u32(v); }
  }
  past.heldGPerM2 /= max(count, 1.0);
  // Three cells abreast, one and two cells out. Measured there, the second
  // row holds 0.2 to 0.65 of the first in a bleed on wet paper, over 0.75
  // under a glaze, and under 0.1 where a thin rim runs out to bare paper.
  let step = -vec2i(round(inward));
  let along = vec2i(-step.y, step.x);
  var nearGPerM2 = 0.0;
  var farGPerM2 = 0.0;
  for (var e = -1; e <= 1; e += 1) {
    nearGPerM2 += textureLoad(totals, vec2u(clamp(at + step + e * along, vec2i(0), size - 1)), 0)[l];
    farGPerM2 += textureLoad(totals, vec2u(clamp(at + 2 * step + e * along, vec2i(0), size - 1)), 0)[l];
  }
  past.ends = least <= bareAt * inside || farGPerM2 > 0.7 * nearGPerM2 || farGPerM2 < 0.15 * nearGPerM2;
  return past;
}

var<workgroup> found: atomic<u32>; // 1: an edge runs through this tile

@compute @workgroup_size(16, 16)
fn findEdges(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(workgroup_id) tile: vec3u,
  @builtin(local_invocation_index) thread: u32,
) {
  if (id.x < cells.nx && id.y < cells.ny && drawn(tile.xy)) {
    if (mayHoldEdge(tile.xy)) { edgesOf(id.xy); } else { textureStore(insideOut, id.xy, vec4f(0.0)); }
  }
  workgroupBarrier();
  if (thread == 0u && drawn(tile.xy)) {
    let across = (cells.nx + tileSide - 1u) / tileSide;
    let down = (cells.ny + tileSide - 1u) / tileSide;
    tiles[3u * across * down + tile.y * across + tile.x] = atomicLoad(&found);
  }
}

// insideOut: the paint inside each layer's edge, g/m²; 0 where none runs by
// this cell, -1 where the paint bleeds. outsideOut: past it, held then where
// (Past). The paint inside is the mean of the 3 x 3 cells, each weighed by
// what it holds, so the edge's own cells count for little.
fn edgesOf(id: vec2u) {
  var least = textureLoad(totals, id, 0).xy;
  var sum = vec2f(0.0);
  var squares = vec2f(0.0);
  let first = max(id, vec2u(1u)) - 1u;
  let last = min(id + 1u, vec2u(cells.nx, cells.ny) - 1u);
  for (var b = first.y; b <= last.y; b += 1u) {
    for (var a = first.x; a <= last.x; a += 1u) {
      let there = textureLoad(totals, vec2u(a, b), 0).xy;
      beside[(b + 1u - id.y) * 3u + a + 1u - id.x] = there;
      least = min(least, there);
      sum += there;
      squares += there * there;
    }
  }
  let inside = squares / max(sum, vec2f(1e-6));
  let steep = (least < edgeAt * inside) & (inside > vec2f(seenGPerM2));
  var fibres = Past(0.0, 4u, true);
  var settled = Past(0.0, 4u, true);
  if (any(steep)) { atomicStore(&found, 1u); }
  if (steep.x) { fibres = pastEdge(id, 0u, least.x, inside.x); }
  if (steep.y) { settled = pastEdge(id, 1u, least.y, inside.y); }
  let ends = vec2<bool>(fibres.ends, settled.ends);
  textureStore(insideOut, id, vec4f(select(vec2f(0.0), select(vec2f(-1.0), inside, ends), steep), 0.0, 0.0));
  textureStore(outsideOut, id, vec4f(fibres.heldGPerM2, settled.heldGPerM2, f32(fibres.cell), f32(settled.cell)));
}
`,Bi=`// Before the render: the cell fields it reads only one value of, gathered
// into one texture, so its fragment stage stays within 8 storage buffers
// (render.wgsl). r the paper's water, mm; g the share of the cell a
// dry brush touched; b how far inside the water's edge the cell
// is (edgeOf); a the surface water's level over the grain, mm. The level takes a search of the
// cell's heights, so it is found here once a cell, not at every pixel (4 ms
// of the picture with the whole sheet wet).

// And which tiles of 16 x 16 cells to draw (T23 step 4): those that may
// show a change since the view was last drawn. That is where water stands,
// where the paper is damp (it darkens, and carries pigment), and where the
// brush went; and once more when all that has ended, to draw what it left.

struct Cells {
  nx: u32,
  ny: u32,
  // 1: every tile; 2: the same for an export, which leaves the view's record
  // as it was; 3: of a sheet just written, its edges not yet looked for.
  drawAll: u32,
  dampMm: f32,  // paper water above this shows
  brushFrom: vec2u, // the cells the brush may have changed, from and up to
  brushTo: vec2u,
};

@group(0) @binding(0) var<uniform> cells: Cells;
@group(0) @binding(1) var<storage, read> paperWaterMm: array<f32>;
@group(0) @binding(2) var<storage, read> touchedShare: array<f32>;
@group(0) @binding(4) var cellsOut: texture_storage_2d<rgba32float, write>;

@group(0) @binding(5) var<storage, read> surfaceWaterMm: array<f32>;
// The grain's g channel (grainTexture in grain/grain.ts): each tile cell's
// 16 heights ascending, 4 x 4 texels a cell.
@group(0) @binding(6) var grainMm: texture_2d<f32>;

// Per tile: 1 to draw it now; then, from tile T (their count) on, 1 if it was
// live when the view was last drawn; then, from 2 T on, 1 if paint may end
// inside its cells (paintEdges.wgsl); then, from 3 T on, 1 if it was last
// found to. Where the water has crossed every cell whole, only an edge found before can show: paint ends softly in water.
@group(0) @binding(7) var<storage, read_write> tiles: array<u32>;

@group(0) @binding(8) var<storage, read> wettedShare: array<f32>; // water/surfaceFlow

const tileSide = 16u;
const grainTileCells = vec2u(128u); // grainTileCells in grain/grain.ts

// The k-th lowest of a tile cell's 16 heights.
fn sortedMm(cell: vec2u, k: u32) -> f32 {
  return textureLoad(grainMm, cell * 4u + vec2u(k % 4u, k / 4u), 0).g;
}

// A cell's water level over its grain: levelMm in grain/level.ts, as the
// surface flow has it. A dry cell's is its lowest point.
fn cellLevelMm(at: vec2u, waterMm: f32) -> f32 {
  let cell = at % grainTileCells;
  if (waterMm <= 0.0) { return sortedMm(cell, 0u); }
  let volume = 16.0 * waterMm;
  var sum = 0.0;
  for (var k = 1u; k < 16u; k += 1u) {
    sum += sortedMm(cell, k - 1u);
    let level = (volume + sum) / f32(k);
    if (level <= sortedMm(cell, k)) { return level; }
  }
  sum += sortedMm(cell, 15u);
  return (volume + sum) / 16.0;
}

var<workgroup> live: atomic<u32>;
var<workgroup> edged: atomic<u32>;

// One workgroup per tile.
@compute @workgroup_size(16, 16)
fn main(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(workgroup_id) tile: vec3u,
  @builtin(local_invocation_index) thread: u32,
) {
  if (id.x < cells.nx && id.y < cells.ny) {
    gather(id.xy);
    let c = id.y * cells.nx + id.x;
    if (surfaceWaterMm[c] > 0.0 || paperWaterMm[c] > cells.dampMm ||
        (all(id.xy >= cells.brushFrom) && all(id.xy < cells.brushTo))) {
      atomicStore(&live, 1u);
    }
    if (shareOf(c) < 1.0) { atomicStore(&edged, 1u); }
  }
  workgroupBarrier();
  if (thread == 0u) {
    let across = (cells.nx + tileSide - 1u) / tileSide;
    let count = across * ((cells.ny + tileSide - 1u) / tileSide);
    let t = tile.y * across + tile.x;
    let now = atomicLoad(&live);
    tiles[t] = max(now, max(tiles[count + t], min(cells.drawAll, 1u)));
    if (cells.drawAll != 2u) { tiles[count + t] = now; }
    tiles[2u * count + t] = max(atomicLoad(&edged), max(tiles[3u * count + t], select(0u, 1u, cells.drawAll == 3u)));
  }
}

// How much of a cell the water has crossed: 0 where it is dry.
fn shareOf(c: u32) -> f32 {
  if (surfaceWaterMm[c] <= 0.0) { return 0.0; }
  return select(1.0, wettedShare[c], wettedShare[c] > 0.0);
}

// The water's edge, finer than the cells: the line where this is 0.5 between
// the cells' centres (render.wgsl, waterAt). Along a straight edge that is
// where the wetted share φ is a half, the line the shares were counted from
// to a tenth of a cell. A line of water thinner than a cell has no cell with
// a half, so the share is held against M, the most round the cell: against
// M (1 - M / 2), a half where a cell there is wet all over, near M itself
// where none is. guess: display.
fn edgeOf(id: vec2u, own: f32) -> f32 {
  var most = own;
  let first = max(id, vec2u(1u)) - 1u;
  let last = min(id + 1u, vec2u(cells.nx, cells.ny) - 1u);
  for (var b = first.y; b <= last.y; b += 1u) {
    for (var a = first.x; a <= last.x; a += 1u) { most = max(most, shareOf(b * cells.nx + a)); }
  }
  return 0.5 + own - most * (1.0 - 0.5 * most);
}

fn gather(id: vec2u) {
  let c = id.y * cells.nx + id.x;
  let share = shareOf(c);
  let edge = clamp(edgeOf(id, share), 0.0, 1.0);
  let level = cellLevelMm(id, surfaceWaterMm[c] / max(share, 1e-6));
  textureStore(cellsOut, id, vec4f(paperWaterMm[c], touchedShare[c], edge, level));
}
`,Vi=`// How the paper's relief is lit: one copy for render.wgsl and grainMips.wgsl,
// prepended to both.
const grainTexelMm = 0.125;                  // grainTexelMm in grain/grain.ts
const lightDir = vec3f(-0.45, -0.55, 0.70);  // guess: display, light from the top left (y is down)
// The grain's slopes are the tile's own, not exaggerated (about 7° RMS on cold
// press). How much the light they catch changes the paper's brightness is a
// display choice: 1 is a matt sheet under this one light and nothing else.
// guess: display, a raking lamp with little fill light.
const grainContrast = 1.5;

// The light the paper's relief catches, against a flat sheet's.
fn grainLight(slope: vec2f, light: vec3f) -> f32 {
  let normal = normalize(vec3f(-slope, 1.0));
  return max(1.0 + grainContrast * (dot(normal, light) / light.z - 1.0), 0.0);
}
`,Hi=`// The grain averaged for a picture drawn smaller than the set resolution
// (render.wgsl, far): level 0 is the tile's own texels, each level above it
// the mean of 2 x 2 of the one below. r the height, mm; g the heights'
// standard deviation inside the texel, mm; b the light the relief catches,
// as the screen shows it (to the power 1 / 2.4), so its mean is the mean of
// the pixels it stands for. grainTexelMm, grainContrast, lightDir and
// grainLight are set ahead of this file (paper.ts).
@group(0) @binding(0) var below: texture_2d<f32>;
@group(0) @binding(1) var to: texture_storage_2d<rgba16float, write>;
// And the pattern the flocs land in (render.wgsl, addFlocked): at level 0 four
// independent normal deviates a texel, mean 0 and variance 1, from a fixed
// seed; above it their means, so a level's variance is a quarter of the one
// below. A repeat of the grain's tile, fixed to the paper as it is.
@group(0) @binding(2) var flocsTo: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var flocsBelow: texture_2d<f32>;

// Jarzynski & Olano's pcg3d (JCGT 9(3), 2020), as three values in (0, 1].
fn random3(seed: vec3u) -> vec3f {
  var v = seed * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return (vec3f(v >> vec3u(8u)) + 1.0) / 16777216.0;
}

// Two normal deviates (Box and Muller).
fn normal2(seed: vec3u) -> vec2f {
  let u = random3(seed);
  let angle = 6.2831853 * u.y;
  return sqrt(-2.0 * log(u.x)) * vec2f(cos(angle), sin(angle));
}

fn heightMm(t: vec2i) -> f32 {
  return textureLoad(below, vec2u(t & (vec2i(textureDimensions(below)) - 1)), 0).r;
}

@compute @workgroup_size(8, 8)
fn base(@builtin(global_invocation_id) id: vec3u) {
  let t = vec2i(id.xy);
  let slope = vec2f(
    heightMm(t + vec2i(1, 0)) - heightMm(t - vec2i(1, 0)),
    heightMm(t + vec2i(0, 1)) - heightMm(t - vec2i(0, 1)),
  ) / (2.0 * grainTexelMm);
  // A plane's heights over a texel spread evenly: 1 / √12 of their range.
  let spreadMm = grainTexelMm * length(slope) / sqrt(12.0);
  let light = pow(grainLight(slope, normalize(lightDir)), 1.0 / 2.4);
  textureStore(to, id.xy, vec4f(heightMm(t), spreadMm, light, 0.0));
  textureStore(flocsTo, id.xy, vec4f(normal2(vec3u(id.xy, 1u)), normal2(vec3u(id.xy, 2u))));
}

@compute @workgroup_size(8, 8)
fn half(@builtin(global_invocation_id) id: vec3u) {
  var mean = vec4f(0.0);
  var square = 0.0;
  var flocs = vec4f(0.0);
  for (var k = 0u; k < 4u; k += 1u) {
    let s = textureLoad(below, id.xy * 2u + vec2u(k % 2u, k / 2u), 0);
    mean += 0.25 * s;
    square += 0.25 * (s.r * s.r + s.g * s.g);
    flocs += 0.25 * textureLoad(flocsBelow, id.xy * 2u + vec2u(k % 2u, k / 2u), 0);
  }
  textureStore(to, id.xy, vec4f(mean.r, sqrt(max(square - mean.r * mean.r, 0.0)), mean.b, 0.0));
  textureStore(flocsTo, id.xy, flocs);
}
`;function Ui(e,t,n,r,i){let a=Math.max(1,e-2*i),o=Math.max(1,t-2*i),s=Math.min(a/n,o/r);return{targetWidthPx:e,targetHeightPx:t,originXPx:(e-n*s)/2,originYPx:(t-r*s)/2,pxPerMm:s}}function Wi(e,t,n){return{xMm:(t-e.originXPx)/e.pxPerMm,yMm:(n-e.originYPx)/e.pxPerMm}}function Gi(e,t,n,r){return{...e,originXPx:t-(t-e.originXPx)*r,originYPx:n-(n-e.originYPx)*r,pxPerMm:e.pxPerMm*r}}function Ki(e,t,n,r){let i=e.pxPerMm>=t,a=i?t/e.pxPerMm:1,o=(n,r,o)=>{let[s,c]=i?[Math.max(0,Math.floor(-n*a)-1),Math.min(o,Math.ceil((r-n)*a)+1)]:[Math.max(0,Math.floor(n)),Math.min(r,Math.ceil(n+o/t*e.pxPerMm))],l=i?0:n;return{sizePx:c-s,originPx:l-s,shiftPx:i?-n*a-s:-s}},s=o(e.originXPx,e.targetWidthPx,n),c=o(e.originYPx,e.targetHeightPx,r);return s.sizePx<=0||c.sizePx<=0?null:{widthPx:s.sizePx,heightPx:c.sizePx,originXPx:s.originPx,originYPx:c.originPx,pxPerMm:i?t:e.pxPerMm,scale:a,shiftXPx:s.shiftPx,shiftYPx:c.shiftPx}}var qi=`// The WGSL copy of colour/km.ts, four bands at a time: the model and its
// limits are there. Prepended to render.wgsl and to gpu-test's kernel, which
// checks the two agree.

// A layer of K and S (dimensionless) over a ground that reflects \`under\`.
fn kmOver(K: vec4f, S: vec4f, under: vec4f) -> vec4f {
  let k = max(K, vec4f(0.0));
  let s = max(S, vec4f(0.0));
  let q = sqrt(k * (k + 2.0 * s));
  let e = exp(-q);
  let e2 = e * e;
  let q2 = q * q;
  let th = select((1.0 - e2) / (1.0 + e2) / q, 1.0 - q2 / 3.0 + 2.0 * q2 * q2 / 15.0, q < vec4f(0.05));
  let sech = 2.0 * e / (1.0 + e2);
  let d = (s + k) * th + 1.0;
  let R = s * th / d;
  let T = sech / d;
  return R + T * T * under / (1.0 - R * under);
}

// The dried surface's share of white light with one more layer on it
// (km.ts, driedSurface).
fn driedSurface(below: f32, area: f32, areaShare: f32) -> f32 {
  if (area <= 0.0) { return below; }
  return below + (areaShare / area - below) * (1.0 - exp(-area));
}

// A surface that sends back the share v of white light, over a ground.
fn underSurface(v: f32, under: vec4f) -> vec4f {
  return v + (1.0 - v) * (1.0 - v) * under / (1.0 - v * under);
}

// The sRGB curve (IEC 61966-2-1), clamped to the gamut first.
fn encodeSrgb(linear: vec3f) -> vec3f {
  let v = clamp(linear, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055, 12.92 * v, v <= vec3f(0.0031308));
}

fn decodeSrgb(encoded: vec3f) -> vec3f {
  return select(pow((encoded + 0.055) / 1.055, vec3f(2.4)), encoded / 12.92, encoded <= vec3f(0.04045));
}
`,Ji={pressDepth:.6,pressS:1.2,lightPressurePa:300,flatPressurePa:3e3,lowerS:.15,liftS:.1,pressLowering:.5,tiltDeg:35,tiltTowardDeg:45,penFullForceN:.3,wellExchangedFraction:.75,jarExchangedFraction:.95,swirlS:1,withdrawalMmPerS:20},Yi={angles:8,heights:48,steps:64,pointShapes:16,lyingShapes:24,minFree:.1,minStiffness:.01},Xi=20*Math.PI/180,Zi=85*Math.PI/180;function Qi(e,t){return e<=t?1:Math.sin(Math.PI/2*(1-e)/(1-t))}var $i=(e,t)=>t.endWidthShare+(1-t.endWidthShare)*Qi(e,t.bellyShare),ea=(e,t)=>Math.max(Yi.minStiffness,Qi(e,t.bellyShare)*Math.min(1,$i(e,t)));function ta(e,t,n,r,i){let a=n/Yi.steps,o=e,s=0,c=0;i&&(i.t[0]=o);for(let e=0;e<Yi.steps;e+=1){let l=e*a,u=ea(n-l,r),d=ea(n-l-a/2,r),f=ea(n-l-a,r),p=t*s/u,m=-Math.cos(o),h=-Math.sin(o),g=s+a/2*m,_=o+a/2*p,v=t*g/d,y=-Math.cos(_),b=-Math.sin(_),x=s+a/2*y,S=o+a/2*v,C=t*x/d,w=-Math.cos(S),T=-Math.sin(S),E=s+a*w,D=o+a*C,O=t*E/f,ee=-Math.cos(D),te=-Math.sin(D);o+=a/6*(p+2*v+2*C+O),s+=a/6*(m+2*y+2*w+ee),c+=a/6*(h+2*b+2*T+te),i&&(i.x[e+1]=s,i.y[e+1]=c,i.t[e+1]=o)}return o}function na(e,t,n,r,i){let a=i=>ta(e,i,n,r)+t,o=0,s=a(0);if(s<=0)return 0;let c=Math.max(.001,i*1.5),l=a(c);for(;l>0&&c<1e6;)o=c,s=l,c*=2,l=a(c);let u=0;for(let e=0;e<60;e+=1){let e=(o*l-c*s)/(l-s),t=a(e);if(Math.abs(t)<1e-9||c-o<1e-9*c)return e;t>0?(o=e,s=t,u===1&&(l/=2),u=1):(c=e,l=t,u===-1&&(s/=2),u=-1)}return(o+c)/2}function ra(e,t,n,r){let i={x:new Float64Array(Yi.steps+1),y:new Float64Array(Yi.steps+1),t:new Float64Array(Yi.steps+1)};ta(e,t,n,r,i);let a=i.x[Yi.steps],o=new Float32Array(25),s=new Float32Array(25),c=new Float32Array(25);for(let e=0;e<25;e+=1){let t=e/24;if(t<=n){let r=(n-t)/n*Yi.steps,l=Math.min(Yi.steps-1,Math.floor(r)),u=r-l,d=e=>e[l]+(e[l+1]-e[l])*u;o[e]=d(i.x)-a,s[e]=Math.max(0,d(i.y)),c[e]=Math.cos(d(i.t))}else o[e]=-a+(t-n),s[e]=0,c[e]=1}return{heelAt:n,force:t,out:o,up:s,cos:c}}function ia(e,t,n=0){let r=new Float32Array(25),i=new Float32Array(25),a=new Float32Array(25).fill(Math.cos(e));for(let t=0;t<25;t+=1){let a=t/24;r[t]=a*Math.cos(e),i[t]=n+(1-a)*Math.sin(e)}return{heelAt:1,force:0,out:r,up:i,cos:a}}var aa=(e,t,n,r)=>{let i=r??{heelAt:0,force:0,out:new Float32Array(25),up:new Float32Array(25),cos:new Float32Array(25)};i.heelAt=e.heelAt+(t.heelAt-e.heelAt)*n,i.force=e.force+(t.force-e.force)*n;for(let r=0;r<25;r+=1)i.out[r]=e.out[r]+(t.out[r]-e.out[r])*n,i.up[r]=e.up[r]+(t.up[r]-e.up[r])*n,i.cos[r]=e.cos[r]+(t.cos[r]-e.cos[r])*n;return i};function oa(e,t){let n=[ia(e,t)],r=0;for(let i=1;i<=Yi.pointShapes;i+=1){let a=-e*(1-i/Yi.pointShapes);r=na(a,e,1,t,r),n.push(ra(a,r,1,t))}for(let i=1;i<=Yi.lyingShapes;i+=1){let a=1-(1-Yi.minFree)*i/Yi.lyingShapes;r=na(0,e,a,t,r),n.push(ra(0,r,a,t))}let i=Math.sin(e),a=[];for(let e=0;e<Yi.heights;e+=1){let t=i*e/(Yi.heights-1),r=1;for(;r<n.length-1&&n[r].up[0]>t;)r+=1;let o=n[r-1],s=n[r],c=o.up[0]-s.up[0],l=c>0?Math.min(1,Math.max(0,(o.up[0]-t)/c)):0;a.push(aa(o,s,l))}return a}var sa=new Map;function ca(e,t){let n=`${t.bellyShare}:${t.endWidthShare}:${e}`,r=sa.get(n);return r||(r=oa(Xi+(Zi-Xi)*e/(Yi.angles-1),t),sa.set(n,r)),r}var la=e=>Math.min(Zi,Math.max(Xi,e)),ua=e=>{let t=(e-Xi)/(Zi-Xi)*(Yi.angles-1),n=Math.min(Yi.angles-2,Math.floor(t));return[n,t-n]};function da(e,t){let[n]=ua(la(e));ca(n,t),ca(n+1,t)}function fa(e,t,n,r){let i=la(t),a=Math.sin(i);if(!(e<a)){let t=ia(i,n,e-a);return r?aa(t,t,0,r):t}let[o,s]=ua(i),c=Math.max(0,e)/a,l=e=>{let t=ca(e,n),r=c*(Yi.heights-1),i=Math.min(Yi.heights-2,Math.floor(r));return aa(t[i],t[i+1],r-i)},u=aa(l(o),l(o+1),s,r);return u.up[0]=e,u}var pa=(e,t)=>e.bellyMm/2*$i(t,e),ma=(e,t)=>e.thicknessShare*e.bellyMm/2*(Qi(t,e.bellyShare)/Math.max(1,$i(t,e))),ha=(e,t)=>({hairMm:e,bellyMm:t,thicknessShare:1,bellyShare:.35,endWidthShare:0,pointRadiusMm:.5}),ga={streakCount:4,wetHold:1},_a=e=>e.bellyMm*(Math.PI*e.thicknessShare+2*(1-e.thicknessShare)),va=1/2.25,ya=({shape:e,fibre:t})=>t.waterMlPerCm3*e.bellyMm*(e.bellyMm*e.thicknessShare)*e.hairMm/1e3*va,ba=e=>({name:e.name,capacityMl:ya(e),shape:e.shape,fibre:e.fibre}),xa=[{name:`no. 4 round`,shape:ha(17.5,3.2),fibre:Jt,clumps:ga},{name:`no. 8 round`,shape:ha(23,5.6),fibre:Jt,clumps:ga},{name:`no. 12 round`,shape:ha(31,7.9),fibre:Jt,clumps:ga},{name:`mop`,shape:ha(35,13),fibre:Jt,clumps:ga},{name:`rigger`,shape:{...ha(30,2.5),pointRadiusMm:.25},fibre:Jt,clumps:{...ga,streakCount:2}},{name:`flat`,shape:{hairMm:16,bellyMm:12,thicknessShare:.3,bellyShare:.35,endWidthShare:1,pointRadiusMm:.4},fibre:Jt,clumps:{...ga,streakCount:7}},{name:`fan`,shape:{hairMm:26,bellyMm:7,thicknessShare:.35,bellyShare:.05,endWidthShare:3.7,pointRadiusMm:.25},fibre:Zt,clumps:{streakCount:8,wetHold:.4}}],Sa=7.3/23,Ca=e=>e*Sa,wa={pointRadiusMm:.5,flatSpread:1.45,flatStretch:1.5,squeezedFraction:.05},Ta={speedSmoothingS:.1,texels:24,maxPatchesPerFrame:12};function Ea(e,t,n=wa,r=Ji){let i=Math.min(1,Math.max(0,t)),a=n.pointRadiusMm+(n.flatSpread*e.shape.bellyMm/2-n.pointRadiusMm)*i,o=a*(1+n.flatStretch*i),s=n.flatSpread*e.shape.bellyMm/2,c=s*s*(1+n.flatStretch);return{acrossMm:a,alongMm:o,capacityMl:ya(e)*(1-n.squeezedFraction*(a*o)/c),peakPa:r.lightPressurePa+(r.flatPressurePa-r.lightPressurePa)*i}}function Da(e,t=wa,n=Ji){let r=null,i={x:0,y:0},a=!1,o=null,s=0,c=0,l=0,u=(r,a,o={x:0,y:0})=>{let{acrossMm:s,alongMm:l,capacityMl:u,peakPa:d}=Ea(e,a,t,n),f=Ta.texels,p=2*l*f/(f-2),m=new Float32Array(f*f);for(let e=0;e<f;e+=1)for(let t=0;t<f;t+=1){let n=((t+.5)/f-.5)*p,r=((e+.5)/f-.5)*p;m[e*f+t]=d*Math.max(0,1-(n/l)**2-(r/s)**2)}let h=l-s;return{centreMm:{x:r.x-h*Math.cos(c),y:r.y-h*Math.sin(c)},angleRad:c,sizeMm:p,texels:f,pressurePa:m,velocityMmPerS:i,motionMmPerS:o,capacityMl:u,headMm:Ca(e.shape.hairMm)}};return{brush:e,get pressDepth(){return l},move(d,f,p,m){if(!d)return r=null,i={x:0,y:0},a=!1,o=null,s=0,l=0,[];let h=r;r=d;let g=m===void 0||o===null?p:m-o;m!==void 0&&(o=m);let _=p/n.pressS,v=l,y=Math.min(1,Math.max(0,f));if(l+=Math.min(_,Math.max(-_,y-l)),!h||!(p>0))return[{...u(d,l),durationS:Math.max(0,p)}];let b=d.x-h.x,x=d.y-h.y;if(g>0){let e=a?1-Math.exp(-g/Ta.speedSmoothingS):1;a=!0,s=0,i={x:i.x+e*(b/g-i.x),y:i.y+e*(x/g-i.y)}}else if(s+=p,s>Ta.speedSmoothingS){let e=1-Math.exp(-p/Ta.speedSmoothingS);i={x:i.x*(1-e),y:i.y*(1-e)}}let S=Math.hypot(b,x);S>.001&&(c=Math.atan2(x,b));let{acrossMm:C}=Ea(e,l,t,n),w=Math.min(Ta.maxPatchesPerFrame,Math.max(1,Math.ceil(S/(C/2)))),T={x:b/p,y:x/p},E=p/w;return Array.from({length:w},(e,t)=>{let n=(t+1)/w;return{...u({x:h.x+n*b,y:h.y+n*x},v+n*(l-v),T),durationS:E}})}}}var Oa=.6,ka=.9,Aa=2,ja=.5,Ma=.35,Na=.6,Pa=.35,Fa=.4;function Ia(e=1){return{partings:[],film:[],lagMm:[],closed:!0,seed:e}}function La(e){e.seed=e.seed+0x6d2b79f5>>>0;let t=e.seed;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}function Ra(e,t,n){let r=()=>La(e),i=Math.min(8,Math.max(1,Math.round(t))),a=Array.from({length:i},(e,t)=>n/i>=Aa&&t<8-i),o=a.map(()=>.65+.7*r()),s=o.reduce((e,t)=>e+t,0),c=[{at:-1,inner:!1,length:0}],l=-1;o.forEach((e,t)=>{let n=2*e/s;a[t]&&c.push({at:l+n*(.35+.3*r()),inner:!0,length:.5+.5*r()}),l+=n,c.push({at:t===i-1?1:l,inner:!1,length:t===i-1?0:.6+.4*r()})}),e.partings=c,e.film=c.slice(1).map(()=>Pa+.65*r()),e.lagMm=e.film.map(()=>0)}var za=(e,t)=>{let n=Math.max(0,(ja-t)/ja);return ka*e.length*(e.inner?n*Na:1-t)};function Ba(e,t,n,r){let i=Math.hypot(r.acrossMm,r.alongMm);!e.closed&&i>0&&(e.lagMm=e.lagMm.map((a,o)=>{let s=za(e.partings[o],t),c=za(e.partings[o+1],t),l=(o===0||o===e.lagMm.length-1?Math.max(s,c):Math.min(s,c))*n.lengthMm,u=Math.min(Fa*l,n.frictionN*l**3/(3*n.bendStiffnessNMm2)),d=-r.acrossMm/i*u;return a+Math.min(i,Math.max(-i,d-a))}))}function Va(e){e.lagMm=e.lagMm.map(()=>0)}function Ha(e,t,n,r){if(n>=1)return e.closed=!0,[];e.closed&&=(Ra(e,t,r),!1);let i=1-n,{partings:a,film:o,lagMm:s}=e,c=s.reduce((e,t)=>e+t,0)/s.length,l=(e,t)=>t===0||t===a.length-1?0:e.inner?Ma:1,u=a.reduce((e,t,n)=>e+l(t,n),0),d=a.map((e,t)=>({at:e.at,from:1-za(e,n),half:u>0?Oa*l(e,t)/u:0}));return o.map((e,t)=>{let n=d[t],a=d[t+1],l=a.at-n.at-n.half-a.half,u=Math.max(0,l)*.65/2,f=2*(s[t]-c)/r,p=t===0,m=t===o.length-1;return{left:n.at,right:a.at,leftFrom:p&&!m?a.from:n.from,rightFrom:m&&!p?n.from:a.from,leftGap:n.half,rightGap:a.half,leftPoint:(n.half>0?u:0)+f,rightPoint:(a.half>0?u:0)-f,film:1-i*(1-e)}})}var Ua=9,Wa=[1,3,5,7],Ga=16,Ka=Ga+2*Wa.length,$=Ka+Wa.length,qa=.5,Ja=-.8,Ya=.8,Xa=.001,Za=1e-5,Qa=.3;function $a(e,t,n,r,i){let a=new Float64Array(8);{let t=0;for(let e=0;e<8;e+=1)t+=Ya**e;for(let n=0;n<8;n+=1)a[n]=e*Ya**n/t}let o=new Float64Array(Ua);for(let e=1;e<Ua;e+=1)o[e]=o[e-1]+a[e-1];let s=Float64Array.from(o,e=>t(e)),c=Float64Array.from(o,e=>n(e)),l=s.map((e,t)=>e*e-c[t]**2),u=Math.max(...s),d=c.map((e,t)=>Math.min(1,e/s[t])),f=Float64Array.from(s),p=Float64Array.from({length:8},(e,t)=>{let n=t===0?a[0]/2:(a[t-1]+a[t])/2;return r(o[t])/n}),m=(s[0]/c[0])**i.widthStiffnessPower,h=Wa.map((t,n)=>{let i=o[t]-(n>0?o[Wa[n-1]]:0);return .75*(r(o[t])*m)*(s[t]/e)**2/i}),g=new Float64Array($),_=new Float64Array($*$),v=!1,y=new Float64Array(27),b=new Float64Array(Ua),x=new Uint8Array(Ua),S=new Float64Array(Ua),C=new Float64Array(Ua),w=new Float64Array(18),T=new Float64Array(18),E=new Float64Array(18),D=new Float64Array(18),O=new Float64Array(Ua),ee=new Float64Array(Ua),te=new Float64Array(Ua),k=new Float64Array(24),ne=new Float64Array(3),A=new Float64Array(3),j=new Float64Array(3),M=new Float64Array(3),re=0,ie=new Float64Array(27),N=new Float64Array(24),P=new Float64Array(24),F=new Float64Array(24),I=new Float64Array(27),L=new Float64Array(27),R=new Float64Array(24),z=new Float64Array(Ua),B=new Float64Array(Ua),V=new Float64Array(Ua),H=new Float64Array(Ua),U=new Float64Array(Ua),W=new Float64Array(Ua),G=new Float64Array($),ae=new Float64Array($),oe=new Float64Array($),K=new Float64Array($),q=new Float64Array($),se=new Float64Array($),J=new Float64Array($),Y=0,ce=!1,le=e=>{_.fill(0);for(let t=0;t<$;t+=1)_[t*$+t]=e},X=e=>{for(let t=0;t<8;t+=1){let n=Math.cos(e[2*t]),r=Math.sin(e[2*t]),i=Math.cos(e[2*t+1]),a=Math.sin(e[2*t+1]);N[3*t]=n*i,N[3*t+1]=n*a,N[3*t+2]=-r,P[3*t]=-r*i,P[3*t+1]=-r*a,P[3*t+2]=-n,F[3*t]=-n*a,F[3*t+1]=n*i,F[3*t+2]=0}I[0]=ne[0],I[1]=ne[1],I[2]=ne[2];for(let e=1;e<Ua;e+=1)for(let t=0;t<3;t+=1)I[3*e+t]=I[3*(e-1)+t]+a[e-1]*N[3*(e-1)+t]},ue=e=>{z[0]=0,B[0]=0,U[0]=0,Wa.forEach((t,n)=>{z[t]=e[Ga+2*n],B[t]=e[Ga+2*n+1],U[t]=e[Ka+n]});for(let e=2;e<8;e+=2)z[e]=(z[e-1]+z[e+1])/2,B[e]=(B[e-1]+B[e+1])/2,U[e]=(U[e-1]+U[e+1])/2;z[8]=z[7],B[8]=B[7],U[8]=U[7]},de=e=>Math.sqrt(c[e]**2+l[e]*(Math.sin(re+U[e])*M[2])**2),fe=()=>{for(let e=0;e<Ua;e+=1){let t=re+U[e],[n,r]=[Math.cos(t),Math.sin(t)];for(let t=0;t<3;t+=1)ie[3*e+t]=n*j[t]+r*M[t];let i=3*Math.max(0,e-1),a=3*Math.min(8,e+1),o=I[a]-I[i],s=I[a+1]-I[i+1],u=Math.hypot(o,s),d=u>1e-9?(ie[3*e+1]*o-ie[3*e]*s)/u:n;f[e]=Math.sqrt(c[e]**2+l[e]*d*d)}},pe=0,me=(e,t,n,r,i)=>{let a=I[3*e]+t*D[2*e]-n[2*e],o=I[3*e+1]+t*D[2*e+1]-n[2*e+1],s=Math.sqrt(a*a+o*o+i*i);return L[3*e]=L[3*e]+r*a/s,L[3*e+1]=L[3*e+1]+r*o/s,pe=r*(a*D[2*e]+o*D[2*e+1])/s,r*(s-i)},he=(e,t)=>{X(e),ue(e);let n=i.contactPenaltyNPerMm,r=i.frictionSmoothingMm,o=0;L.fill(0),V.fill(0),H.fill(0),W.fill(0);for(let e=1;e<Ua;e+=1){let t=I[3*e+2],a=f[e],s=Math.max(Ja,z[e]),c=Math.max(Ja,B[e]),u=1+(s+c)/2,d=de(e),p=d/u,m=i.contactShrink*p-t;if(m>0){o+=.5*n*m*m,L[3*e+2]=L[3*e+2]-n*m;let t=-n*m*i.contactShrink*p/(2*u);z[e]>Ja&&(V[e]=V[e]+t),B[e]>Ja&&(H[e]=H[e]+t);let r=re+U[e];W[e]=W[e]+n*m*i.contactShrink*l[e]*M[2]**2*Math.sin(r)*Math.cos(r)/(d*u)}if(!x[e])continue;o+=C[e]*t,L[3*e+2]=L[3*e+2]+C[e];let h=S[e];o+=me(e,0,w,.5*h,r),o+=me(e,-a*(1+s),T,qa*h/2,r),z[e]>Ja&&(V[e]=V[e]-a*pe),o+=me(e,a*(1+c),E,qa*h/2,r),B[e]>Ja&&(H[e]=H[e]+a*pe)}let s=0,c=0,u=0;for(let e=7;e>=0;--e)s+=L[3*(e+1)],c+=L[3*(e+1)+1],u+=L[3*(e+1)+2],R[3*e]=a[e]*s,R[3*e+1]=a[e]*c,R[3*e+2]=a[e]*u;let g=i.bendExponent,_=i.internalFrictionNMm;for(let e=0;e<8;e+=1){let t=N[3*e]-(e===0?A[0]:N[3*(e-1)]),n=N[3*e+1]-(e===0?A[1]:N[3*(e-1)+1]),r=N[3*e+2]-(e===0?A[2]:N[3*(e-1)+2]),a=t*t+n*n+r*r,s=0;a>0&&(o+=p[e]/g*a**(g/2),s=p[e]*a**(g/2-1));let c=re+U[e],[l,u]=[Math.cos(c),Math.sin(c)],h=l*j[0]+u*M[0],v=l*j[1]+u*M[1],y=u*M[2],b=t*h+n*v+r*y,x=p[e]*(m-1)*b;o+=.5*x*b,W[e]=W[e]+x*(t*(l*M[0]-u*j[0])+n*(l*M[1]-u*j[1])+r*l*M[2]);let S=s*t+x*h,C=s*n+x*v,w=s*r+x*y;if(e%2==1){let s=i.lateralStiffnessNPerMm*f[e]*f[e],c=i.bendSpreadSlope*d[e],l=Math.sqrt(a+Xa*Xa),u=l-Xa,p=z[e]-c*u,m=B[e]-c*u;o+=.5*s*(p*p+m*m),V[e]=V[e]+s*p,H[e]=H[e]+s*m;let h=-s*c*(p+m)/l;S+=h*t,C+=h*n,w+=h*r}if(_>0){let i=t-k[3*e],a=n-k[3*e+1],s=r-k[3*e+2],c=Math.sqrt(i*i+a*a+s*s+Xa*Xa);o+=_*(c-Xa),S+=_*i/c,C+=_*a/c,w+=_*s/c}R[3*e]=R[3*e]+S,R[3*e+1]=R[3*e+1]+C,R[3*e+2]=R[3*e+2]+w,e>0&&(R[3*(e-1)]=R[3*(e-1)]-S,R[3*(e-1)+1]=R[3*(e-1)+1]-C,R[3*(e-1)+2]=R[3*(e-1)+2]-w)}for(let e=0;e<8;e+=1)t[2*e]=R[3*e]*P[3*e]+R[3*e+1]*P[3*e+1]+R[3*e+2]*P[3*e+2],t[2*e+1]=R[3*e]*F[3*e]+R[3*e+1]*F[3*e+1];for(let e=2;e<8;e+=2)for(let t of[e-1,e+1])V[t]=V[t]+V[e]/2,H[t]=H[t]+H[e]/2,W[t]=W[t]+W[e]/2;return V[7]+=V[8],H[7]+=H[8],W[7]+=W[8],Wa.forEach((e,t)=>{let n=U[e]-(t>0?U[Wa[t-1]]:0);if(o+=.5*h[t]*n*n,W[e]=W[e]+h[t]*n,t>0){let e=Wa[t-1];W[e]=W[e]-h[t]*n}}),Wa.forEach((e,n)=>{t[Ga+2*n]=V[e],t[Ga+2*n+1]=H[e],t[Ka+n]=W[e]}),o},Z=e=>{let t=Math.asin(Math.min(1,Math.max(-1,-e[2]))),n=Math.atan2(e[1],e[0]);for(let e=0;e<8;e+=1)g[2*e]=t,g[2*e+1]=n;g.fill(0,Ga)},Q={nodesMm:y,forcesN:b,halfWidthsMm:f,widthways:ie,leftMm:O,rightMm:ee,thicknessMm:te,arcMm:o,lengthsMm:a,get iterations(){return Y},get converged(){return ce},get forceN(){let e=0;for(let t of b)e+=t;return e},unknowns:g,energyAt:(e,t)=>he(e,t),reset(e){Z(e),le(.05),x.fill(0),b.fill(0),k.fill(0),v=!0,ce=!1},solve(e,t,n=0){v||Q.reset(t),ne.set([e[0],e[1],e[2]]),A.set([t[0],t[1],t[2]]);let r=Math.hypot(t[0],t[1]),[a,o]=r>0?[t[0]/r,t[1]/r]:[1,0];j.set([-o,a,0]),M.set([-t[2]*a,-t[2]*o,r]),re=n,oe.set(g);let c=he(oe,G);for(Y=0,ce=!1;Y<i.maxIterations;Y+=1){let e=0;for(let t of G)e=Math.max(e,Math.abs(t));if(e<Za){ce=!0;break}let t=0,n=0;for(let e=0;e<$;e+=1){let r=0;for(let t=0;t<$;t+=1)r-=_[e*$+t]*G[t];K[e]=r,t+=r*G[e],n=Math.max(n,Math.abs(r))}if(!(t<0)){le(.05),t=0,n=0;for(let e=0;e<$;e+=1)K[e]=-.05*G[e],t+=K[e]*G[e],n=Math.max(n,Math.abs(K[e]))}let r=n>Qa?Qa/n:1,i=0,a=!1;for(let e=0;e<30;e+=1){for(let e=0;e<$;e+=1)q[e]=oe[e]+r*K[e];if(i=he(q,ae),i<=c+1e-4*r*t){a=!0;break}r*=.5}if(!a)break;let o=0;for(let e=0;e<$;e+=1)se[e]=ae[e]-G[e],q[e]=q[e]-oe[e],o+=q[e]*se[e],oe[e]=oe[e]+q[e],G[e]=ae[e];if(c=i,o>1e-14){let e=0;for(let t=0;t<$;t+=1){let n=0;for(let e=0;e<$;e+=1)n+=_[t*$+e]*se[e];J[t]=n,e+=n*se[t]}let t=(o+e)/(o*o);for(let e=0;e<$;e+=1)for(let n=0;n<$;n+=1)_[e*$+n]=_[e*$+n]+t*q[e]*q[n]-(J[e]*q[n]+q[e]*J[n])/o}}g.set(oe),X(g),ue(g),fe();for(let e=0;e<8;e+=1){let t=0;for(let n=0;n<3;n+=1){let r=N[3*e+n]-(e===0?A[n]:N[3*(e-1)+n]);t+=(r-k[3*e+n])**2}if(t>Xa*Xa)for(let t=0;t<3;t+=1)k[3*e+t]=N[3*e+t]-(e===0?A[t]:N[3*(e-1)+t])}let l=i.contactPenaltyNPerMm,d=Uint8Array.from(x),p=(e,t,n)=>{let r=I[3*e]+t*D[2*e],a=I[3*e+1]+t*D[2*e+1],o=Math.hypot(r-n[2*e],a-n[2*e+1]);d[e]&&o<i.frictionSmoothingMm||(n[2*e]=r,n[2*e+1]=a)};for(let e=0;e<Ua;e+=1){let t=I[3*e+2],n=f[e],r=Math.max(Ja,z[e]),a=Math.max(Ja,B[e]);O[e]=n*(1+r),ee[e]=n*(1+a),te[e]=de(e)/(1+(r+a)/2);let o=e===0?0:i.contactShrink*te[e]-t;b[e]=o>0?l*o:0,p(e,0,w),p(e,-O[e],T),p(e,ee[e],E),x[e]=+(e>0&&t<te[e]),S[e]=i.frictionCoefficient*b[e],C[e]=i.wetAdhesionN*s[e]/u;for(let t=0;t<3;t+=1)y[3*e+t]=I[3*e+t]}for(let e=0;e<Ua;e+=1){let t=Math.max(0,e-1),n=Math.min(8,e+1),r=I[3*n]-I[3*t],i=I[3*n+1]-I[3*t+1],a=Math.hypot(r,i);if(a>1e-9)r/=a,i/=a;else{r=A[0],i=A[1];let e=Math.hypot(r,i)||1;r/=e,i/=e}D[2*e]=-i,D[2*e+1]=r,x[e]&&!d[e]&&(T[2*e]=I[3*e]-O[e]*D[2*e],T[2*e+1]=I[3*e+1]-O[e]*D[2*e+1],E[2*e]=I[3*e]+ee[e]*D[2*e],E[2*e+1]=I[3*e+1]+ee[e]*D[2*e+1])}}};return Q}var eo={frictionCoefficient:.4,bendExponent:2,wetAdhesionN:.003,bendSpreadSlope:1.15,widthStiffnessPower:1,squeezedFraction:.05,contactShrink:.5,contactPenaltyNPerMm:5,frictionSmoothingMm:.01},to=.73,no=.3,ro=.4,io=.06,ao=1.5,oo=4,so={iterations:300,texels:32,maxPatchesPerFrame:12,speedSmoothingS:.1};function co(e,t=eo,n=Ji,r=Ia()){let{shape:i,fibre:a}=e,o=i.hairMm,s=pa(i,0),c=ya(e),l=a.stiffnessPerAreaN*Math.PI*s*ma(i,0),u=NaN,d=NaN,f=NaN,p=0,m=0,h=0,g=0,_=0,v=1,y=0,b=0,x=Math.max(i.pointRadiusMm,pa(i,1)),S=Math.max(i.pointRadiusMm,ma(i,1)),C=(s/ma(i,0))**t.widthStiffnessPower,w=(e,t,r)=>{if(e===u&&t===d&&r===f)return;u=e,d=t,f=r,p=Math.PI/2-e*Math.PI/180;let a=t*Math.PI/180;m=-Math.cos(a),h=-Math.sin(a);let s=r*Math.PI/180,c=Math.cos(s),l=Math.sin(s),w=Math.sin(p),T=Math.cos(p);_=Math.sqrt(S**2+(x**2-S**2)*(l*T)**2)-S,v=c*c+C*l*l,g=o*w+_,y=g+ma(i,0),b=Math.max(.1*o,g-n.pressLowering*o),da(p,i)};w(n.tiltDeg,n.tiltTowardDeg,0);let T=Float32Array.from({length:25},(e,t)=>pa(i,t/24)),E=Float32Array.from({length:25},(e,t)=>ma(i,t/24)),D=Math.max(...T),O=T.indexOf(D),ee=0;for(let e=1;e<25;e+=1)ee+=(T[e-1]+T[e])*o/24;let te={...t,...a,contactPenaltyNPerMm:t.contactPenaltyNPerMm*(a.stiffnessPerAreaN/to),maxIterations:so.iterations},k=$a(o,e=>Math.max(i.pointRadiusMm,pa(i,e/o)),e=>Math.max(i.pointRadiusMm,ma(i,e/o)),e=>l*ea(e/o,i),te),ne=e.clumps.wetHold,A=y,j=1/0,M=null,re=``,ie=fa(1,p,i),N=l/(o*o),P=e=>{let t=.02*o,n=g;if(!(e>0))return n;let r=N*v,a=e=>Math.max(0,e-_)/o;for(let o=0;o<20;o+=1){let o=(t+n)/2;fa(a(o),p,i,ie),ie.force*r>e?t=o:n=o}return(t+n)/2},F={ferruleMm:{x:0,y:0},heightMm:A,tipMm:{x:0,y:0},freeTipMm:{x:0,y:0},touching:!1,normalForceN:0,contactLengthMm:0,contactWidthMm:0,lineMm:new Float32Array(50),sectionsMm:new Float32Array(275),cohesion:ne},I={x:0,y:0},L=!1,R=null,z=0,B=null,V=null,H=new Float32Array(25),U=new Float32Array(25),W=new Float32Array(25),G=new Float32Array(25),ae=new Float32Array(25),oe=new Float32Array(25),K=new Float32Array(25),q=new Float32Array(25),se=new Float32Array(25),J=new Float32Array(25),Y=new Float32Array(25),ce=new Float32Array(25),le=new Float32Array(25),X=new Float32Array(25),ue=new Float32Array(25),de=new Float32Array(25),fe=new Float32Array(25),pe=new Float32Array(25),me=new Float32Array(25),he=new Float32Array(25),Z=new Float32Array(25),Q=new Float32Array(25),ge=new Float32Array(25),_e=new Float32Array(25),ve=new Float32Array(25),ye=[0,1,2].map(()=>new Float32Array(25)),be=()=>{let e=k.nodesMm,n=k.arcMm,r=k.lengthsMm,i=(t,n)=>{let i=t>0?(e[3*t+n]-e[3*(t-1)+n])/r[t-1]:null,a=t<8?(e[3*(t+1)+n]-e[3*t+n])/r[t]:null;return i===null?a:a===null?i:(i+a)/2},a=e=>k.forcesN[e]/((e>0?r[e-1]:0)/2+(e<8?r[e]:0)/2),c=t.wetAdhesionN/(o/8),l=k.widthways,u=0;for(let t=0;t<25;t+=1){let d=t/24*o;for(;u<7&&d>n[u+1];)u+=1;let f=r[u],p=Math.min(1,Math.max(0,(d-n[u])/f)),m=p*p,h=m*p,g=2*h-3*m+1,_=h-2*m+p,v=-2*h+3*m,y=h-m,b=t=>g*e[3*u+t]+_*f*i(u,t)+v*e[3*(u+1)+t]+y*f*i(u+1,t);H[t]=b(0),U[t]=b(1),W[t]=b(2);let x=(1-p)*i(u,2)+p*i(u+1,2);G[t]=Math.sqrt(Math.max(0,1-Math.min(1,x*x))),ge[t]=(1-p)*a(u)+p*a(u+1)+c*T[t]/s;let S=e=>(1-p)*(e[u]/k.halfWidthsMm[u]-1)+p*(e[u+1]/k.halfWidthsMm[u+1]-1);_e[t]=S(k.leftMm),ve[t]=S(k.rightMm);for(let e=0;e<3;e+=1)ye[e][t]=(1-p)*l[3*u+e]+p*l[3*(u+1)+e]}for(let e=0;e<25;e+=1){let t=Math.max(0,e-1),n=Math.min(24,e+1),r=H[n]-H[t],i=U[n]-U[t],a=Math.hypot(r,i);ce[e]=a>1e-6?r/a:m,le[e]=a>1e-6?i/a:h;let[o,s,c]=[ye[0][e],ye[1][e],ye[2][e]],l=Math.hypot(o,s,c)||1,u=(-o*le[e]+s*ce[e])/l;X[e]=u,ue[e]=(o*ce[e]+s*le[e])/l,de[e]=c/l;let d=e=>Math.sqrt(E[e]**2+(T[e]**2-E[e]**2)*u*u),f=d(e),p=f+ro*(1-ne)*(d(O)-f),[g,_]=[_e[e],ve[e]];oe[e]=p*(1+g),K[e]=p*(1+_);let v=E[e]**2,y=(T[e]**2-v)*de[e]**2,b=1+(g+_)/2;q[e]=Math.sqrt(v+y)/b,se[e]=Math.sqrt(v*G[e]**2+y)/b}},xe=()=>{let e=-1,t=-1,n=k.forcesN[8]>0;for(let r=0;r<25;r+=1){let a=q[r],o=se[r]-W[r],s=r===24&&n;s&&(o=Math.max(o,i.pointRadiusMm)),ae[r]=Math.max(0,o);let c=o<=0?1:1-Math.min(1,o/a),l=o<=0?0:Math.sqrt(Math.max(0,1-c*c)),u=Math.max(i.pointRadiusMm,E[r]),d=Math.max(i.pointRadiusMm,T[r]),f=u*u,p=d*d-f,[m,h,g]=[X[r],ue[r],de[r]],_=f+p*g*g,v=_+p*m*m,y=Math.sqrt(f+p*m*m),b=u*Math.sqrt(v/_),x=-c*p*g/Math.sqrt(_);me[r]=p*m*h/v,he[r]=d*u/Math.sqrt(v)/b,fe[r]=x*m,pe[r]=x*h;let S=1-f/(d*d);Z[r]=-c*(p/d)*g/Math.sqrt(_),Q[r]=1-S+S*y*(m+me[r]*h)/d,J[r]=oe[r]*l*(b/y),Y[r]=K[r]*l*(b/y),s&&(J[r]=Math.max(J[r],i.pointRadiusMm),Y[r]=Math.max(Y[r],i.pointRadiusMm)),J[r]+Y[r]>0&&(e<0&&(e=r),t=r)}if(e<0)return null;let r=0;for(let n=e;n<=t;n+=1)r=Math.max(r,J[n]+Y[n]);let a=0;for(let n=e+1;n<=t;n+=1)a+=(J[n-1]+Y[n-1]+J[n]+Y[n])/2*Math.hypot(H[n]-H[n-1],U[n]-U[n-1]);return{first:e,last:t,areaMm2:a,widthMm:r}},Se=(n,a,u,d)=>{let f=Math.max(0,n-1),p=H[a]-H[f],g=U[a]-U[f],_=Math.hypot(p,g);_<1e-6?(p=m,g=h):(p/=_,g/=_);let v=Math.atan2(g,p),y=1/0,b=-1/0,x=1/0,S=-1/0;for(let e=f;e<=a;e+=1){let t=H[e]-fe[e]*le[e]+pe[e]*ce[e],n=U[e]+fe[e]*ce[e]+pe[e]*le[e],r=t*p+n*g,i=-t*g+n*p,a=Math.max(J[e],Y[e]),[o,s]=[ce[e],le[e]],[c,l]=[-s+me[e]*o,o+me[e]*s],u=he[e],d=a*Math.hypot(c*p+l*g,u*(o*p+s*g)),f=a*Math.hypot(l*p-c*g,u*(s*p-o*g));y=Math.min(y,r-d),b=Math.max(b,r+d),x=Math.min(x,i-f),S=Math.max(S,i+f)}let C=so.texels,w=Math.min(40,Math.max(b-y,S-x,4*i.pointRadiusMm)*C/(C-2)),T=(y+b)/2,E=(x+S)/2,D=T*p-E*g,O=T*g+E*p,te=w/C,k=new Uint8Array(C*C),M=new Float32Array(C*C),re=new Float32Array(C*C),ie=new Float32Array(C*C),N=new Float32Array(C*C).fill(1),P=0;Ba(r,ne,{lengthMm:o,bendStiffnessNMm2:l,frictionN:t.frictionCoefficient*u},{acrossMm:d.y*p-d.x*g,alongMm:d.x*p+d.y*g});let F=Ha(r,e.clumps.streakCount,ne,2*s),I=F.length>0?{across:re,along:ie,bands:F,opening:3/o,edge:io}:null,L=0;for(let e=0;e<C;e+=1)for(let t=0;t<C;t+=1){let n=((t+.5)/C-.5)*w,r=((e+.5)/C-.5)*w,i=D+n*p-r*g,o=O+n*g+r*p,s=-1,c=1/0;for(let n=f;n<a;n+=1){if(J[n]+Y[n]<=0&&J[n+1]+Y[n+1]<=0)continue;let r=H[n+1]-H[n],a=U[n+1]-U[n],l=Math.hypot(r,a);r=l>1e-6?r/l:ce[n],a=l>1e-6?a/l:le[n];let u=i-H[n],d=o-U[n],f=fe[n+1]-fe[n],p=pe[n+1]-pe[n],m=(me[n]+me[n+1])/2,h=u*-a+d*r-fe[n],g=u*r+d*a-pe[n],_=Math.max(l/4,l+p-m*f),v=l>1e-6?Math.min(1,Math.max(0,(g-m*h)/_)):0,y=h-v*f,b=g-v*(l+p)-m*y,x=y>0,S=x?Y[n]:J[n],w=S+((x?Y[n+1]:J[n+1])-S)*v,T=b/(he[n]+(he[n+1]-he[n])*v),E=w>0?(y*y+T*T)/(w*w):1/0,D=()=>{let r=x?K:oe,i=r[n]+(r[n+1]-r[n])*v,a=(Q[n]+(Q[n+1]-Q[n])*v)/i;re[e*C+t]=Z[n]+(Z[n+1]-Z[n])*v+y*a,ie[e*C+t]=(n+v)/24};if(E>=1){s<0&&Math.abs(b)<c&&(D(),c=Math.abs(b));continue}let O=(ae[n]+(ae[n+1]-ae[n])*v)*(ge[n]+(ge[n+1]-ge[n])*v);O*(1-E)<=s||(s=O*(1-E),D())}if(s<0)continue;let l=e*C+t;k[l]=1,L+=1,M[l]=s}if(I){N.fill(0);for(let e=0;e<C-1;e+=1)for(let t=0;t<C-1;t+=1){let n=e*C+t;if([n,n+1,n+C,n+C+1].some(e=>k[e]))for(let e=0;e<16;e+=1){let t=(e%oo+.5)/oo,r=(Math.floor(e/oo)+.5)/oo,i=e=>(e[n]*(1-t)+e[n+1]*t)*(1-r)+(e[n+C]*(1-t)+e[n+C+1]*t)*r,a=rn(I,i(re),i(ie)).share/16;a<=0||(N[n]+=a*(1-t)*(1-r),N[n+1]+=a*t*(1-r),N[n+C]+=a*(1-t)*r,N[n+C+1]+=a*t*r)}}}for(let e=0;e<C*C;e+=1)P+=M[e]*N[e];let R=te*te,z=new Float32Array(C*C),B=0,V=0,W=0;for(let e=0;e<C*C;e+=1){if(!k[e])continue;let t=P>0?u*1e6*M[e]/(P*R):0;z[e]=t;let n=t*N[e]*R*1e-6;W+=n;let r=e%C,i=(e-r)/C,a=((r+.5)/C-.5)*w,o=((i+.5)/C-.5)*w;B+=n*(D+a*p-o*g),V+=n*(O+a*g+o*p)}let G=L*R;return{patch:{centreMm:{x:D,y:O},angleRad:v,sizeMm:w,texels:C,pressurePa:z,...I?{bands:I}:{},forceN:u,capacityMl:c*(1-t.squeezedFraction*Math.min(1,G/ee)),headMm:Math.min(o,A),layerHeadMm:Math.min(o,j)},centre:W>0?{x:B/W,y:V/W}:{x:D,y:O},lengthMm:b-y,areaMm2:G}},Ce=(e,t)=>{F.ferruleMm=e,F.heightMm=A,F.freeTipMm=t,F.tipMm={x:k.nodesMm[24],y:k.nodesMm[25]};let n=F.sectionsMm;for(let e=0;e<25;e+=1){F.lineMm[2*e]=H[e],F.lineMm[2*e+1]=U[e];let t=Math.max(0,e-1),r=Math.min(24,e+1),i=Math.hypot(H[r]-H[t],U[r]-U[t],W[r]-W[t])||1,a=(W[t]-W[r])/i,o=Math.sqrt(Math.max(0,1-a*a)),[s,c,l]=[X[e],ue[e],de[e]],u=a*c+o*l,d=o*c-a*l,f=E[e]**2,p=T[e]**2-f,m=Math.sqrt(f+p*u*u),h=f+p*(s*s+u*u),g=Math.sqrt(f+p*s*s),_=m>0&&g>0?Math.sqrt(f*h)/(m*g):1,v=m>0?p*s*u/m:0,y=h>0?p*d/h:0,b=K[e]*_;n.set([H[e],U[e],W[e],oe[e]*_,b,m/(1+(_e[e]+ve[e])/2),-le[e],ce[e],v,y*s*b,y*(s*v+u*m)],11*e)}};return{brush:e,get pressDepth(){return Math.min(1,Math.max(0,(y-A)/(y-b)))},state:F,wet(t){let n=a.splitSaturation-a.cohesionGoneSaturation,r=n>0?Math.min(1,Math.max(0,(t-a.cohesionGoneSaturation)/n)):+(t>a.splitSaturation);ne=e.clumps.wetHold*r,F.cohesion=ne,te.lateralStiffnessNPerMm=a.lateralStiffnessNPerMm*(no+.7*ne)},move(e,t,a,s,c={}){let l=y;w(c.tiltDeg??n.tiltDeg,c.tiltTowardDeg??n.tiltTowardDeg,c.turnDeg??0),F.touching||(A+=Math.max(0,y-l));let u=M??e;M=e;let d=s===void 0||R===null?a:s-R;s!==void 0&&(R=s);let g=Math.hypot(e.x-u.x,e.y-u.y),v=a>0?Math.min(Math.max(1,c.maxPatches??so.maxPatchesPerFrame),Math.max(1,Math.ceil(g/Math.max(i.pointRadiusMm,F.contactLengthMm/8)))):1,x=a/v,S=c.forceN!==void 0,C=A,T=S?t?P(c.forceN):y:t?b:y,E=(y-b)/(t?n.lowerS:n.liftS),D=[];for(let t=0;t<v;t+=1){let n=(t+1)/v,a={x:u.x+n*(e.x-u.x),y:u.y+n*(e.y-u.y)};if(S)A=C+n*(T-C);else{let e=E*x;A+=Math.min(e,Math.max(-e,T-A))}fa(Math.max(0,A-_)/o,p,i,ie);let s=ie.out[24]*o,c={x:a.x+s*m,y:a.y+s*h},l=`${a.x},${a.y},${A},${p},${m},${h},${f},${ne}`;if(l!==re||!k.converged){let e=Math.cos(p);k.solve([a.x,a.y,A],[m*e,h*e,-Math.sin(p)],f*Math.PI/180),re=l}be();let d=k.forceN>0?xe():null;if(!d){Va(r),j=1/0,B=null,V=null,L=!1,F.touching=!1,F.normalForceN=0,F.contactLengthMm=0,F.contactWidthMm=0,Ce(a,c);continue}let g=k.forceN;j=A<j?A:j+(A-j)*(1-Math.exp(-x/ao));let y=Se(d.first,d.last,g,{x:(e.x-u.x)/v,y:(e.y-u.y)/v});F.touching=!0,F.normalForceN=g,F.contactLengthMm=y.lengthMm,F.contactWidthMm=d.widthMm,Ce(a,c);let b=B&&x>0?{x:(y.centre.x-B.x)/x,y:(y.centre.y-B.y)/x}:{x:0,y:0};B=y.centre,D.push({...y.patch,motionMmPerS:b,durationS:x})}if(B){if(d>0&&V){let e=(B.x-V.x)/d,t=(B.y-V.y)/d,n=L?1-Math.exp(-d/so.speedSmoothingS):1;L=!0,z=0,I={x:I.x+n*(e-I.x),y:I.y+n*(t-I.y)}}else if(d<=0&&(z+=a,z>so.speedSmoothingS)){let e=1-Math.exp(-a/so.speedSmoothingS);I={x:I.x*(1-e),y:I.y*(1-e)}}(d>0||!V)&&(V=B)}let O=I;return B||(I={x:0,y:0}),D.map(e=>({...e,velocityMmPerS:O}))}}}var lo={gravityMmPerS2:{group:`nature`,label:`gravity`,unit:`mm/s²`,min:0,max:2e4,confidence:`measured`,source:`standard gravity (3rd CGPM, 1901)`,changes:`Makes water run downhill and grains sink.`,tunable:!1},viscosityMm2PerS:{group:`nature`,label:`how thick water is`,unit:`mm²/s`,min:.3,max:2,confidence:`measured`,source:`CRC Handbook, water at 20 °C`,changes:`Slows the flow, the sinking grains and the film a brush wipes.`,tunable:!1},dryDepthMm:{group:`model`,label:`depth that counts as dry`,unit:`mm`,min:1e-5,max:.001,confidence:`guess`,source:`numerical: 0.1 µm, far below anything visible`,changes:`Under it a cell's surface is dry: no flow out, nothing lifts.`,experiment:`None: a numerical floor. Halve it and see that nothing moves.`},surfaceTensionNPerM:{group:`nature`,label:`water's surface tension`,unit:`N/m`,min:.02,max:.08,confidence:`measured`,source:`CRC Handbook, pure water at 20 °C (gum and ox gall lower it)`,changes:`Holds a wash's edge on dry paper, rounds a stroke up, pulls two films that touch level, and sets the brush's meniscus.`,tunable:!1},densityKgPerM3:{group:`nature`,label:`water's density`,unit:`kg/m³`,min:900,max:1100,confidence:`measured`,source:`CRC Handbook, water at 20 °C`,changes:`Water's weight: in the pinning depth, the grains' sinking, the brush.`,tunable:!1},contactAngleDryDeg:{group:`paper`,label:`how water beads on the dry sheet`,unit:`°`,min:0,max:130,confidence:`sourced`,source:`85 to 125° on sized papers (paper.md [20, 22]); low`,changes:`How far water stands up at its edge before it moves onto dry paper.`,experiment:`A drop under 3 mm wide on dry paper, photographed from the side: θ = 2 atan(2 × height / width).`},surfaceLayerMm:{group:`paper`,label:`the top layer of fibres`,unit:`mm`,min:.005,max:.1,confidence:`inferred`,source:`one cotton fibre, 15 to 20 µm`,changes:`How damp the paper must be before a stroke spreads on it.`,experiment:`Wet a patch; after the shine goes lay a stroke across its edge at 1, 2, 5 and 10 min. The wait after which the edge stays hard, matched in the app.`},stainHoldShare:{group:`paper`,label:`how much of a staining pigment it holds`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`1 on paper, whose fibres hold a staining pigment; 0 on a glaze, where it lifts like any other`,changes:`How much a pigment's staining slows its lifting and its soaking on this surface.`,experiment:`Quinacridone dried on the sheet and on a white plate, re-wetted and lifted with a thirsty brush: what is left on each.`},residualFilmMm:{group:`model`,label:`the film flow leaves behind`,unit:`mm`,min:1e-4,max:.01,confidence:`guess`,source:`1 µm, ten times the dry depth`,changes:`Flow cannot thin a cell below it; only the paper and the air take it.`,experiment:`Research: the film a receding edge leaves. No desk experiment separates it from what the paper drinks.`},washTensionLossNPerM:{group:`paint`,label:`surface tension a tea-strength wash loses against water`,unit:`N/m`,min:1e-4,max:.025,confidence:`guess`,source:`no measurement exists; a bleed of millimetres to centimetres points at 0.1 to 1 mN/m (wet-into-wet.md, section 1); low`,changes:`How far and how fast colour bleeds from a wet stroke into clear water that touches it: 2 mm or 20.`,experiment:`The bleed itself, filmed over a ruler: a wet stroke of paint joined by a clear one, the colour's front at 5 s and 30 s. Or drop weights: count the drops from one pipette in 5 g of water and in 5 g of the wash; 3 % more drops is 2 mN/m (the slow, equilibrium end).`},tensionLossCapNPerM:{group:`paint`,label:`the most surface tension a paint's vehicle takes off water`,unit:`N/m`,min:.01,max:.03,confidence:`sourced`,source:`gum arabic at equilibrium, 46.9 against 72.8 mN/m (evaporation.md [25])`,changes:`How hard thick paint, or a wash nearly dry, can pull against clear water.`,experiment:`The drop count on a milk-strength wash: drops in 5 g of it against drops in 5 g of water.`},tensionHalfLossGPerL:{group:`paint`,label:`the vehicle that takes off half of what a full surface loses`,unit:`g/L`,min:.25,max:16,confidence:`guess`,source:`Langmuir's law, with gum arabic at its equilibrium loss by 0.5 % (5 g/L, evaporation.md [25]): a third of tea's 3.2 g/L, so a tea stroke dries evenly (T26); low`,changes:`How much harder a strong paint pulls than a weak one: linear, milk charged into a wet tea wash pulls its water out and leaves a pale hole; at 1 g/L milk takes off 1.3 times what tea does and the colours mingle. Too high, and a thin wash's water runs to its middle as it dries.`,experiment:`Charge milk-strength paint into a shiny tea-strength wash of another colour and watch it for 30 s: a pale centre opening means this is too high; a charge that does not spread past its brushed edge in a few seconds, too low.`},surfaceFillLPerGPerS:{group:`paint`,label:`how fast the paint's gum covers a fresh surface`,unit:`L/(g·s)`,min:5e-4,max:1,confidence:`guess`,source:`Gum arabic is a large molecule and slow to a fresh surface; no time series was found (wet-into-wet.md, How large is Δγ?; wet-spread.md, A1); low`,changes:`Where a stroke on a wet sheet pulls: slow, at the paint's own edge, so the paint itself spreads and thick paint pulls harder than thin; fast, in the clear water ahead, where the last trace of gum ends, and a ring opens round the stroke.`,experiment:`Float fine pepper on a tray of still water and touch it with a brush of coffee, then of cream: film how fast the clear patch opens in the first second and over the next ten. Or a pendant drop of each mix from a pipette, photographed from the side each second: its shape gives the tension as it falls.`},mixingGrains:{group:`paint`,label:`how far running water mixes the paint along its path`,unit:`grain spacings`,min:0,max:5,confidence:`guess`,source:`Water through a packed bed mixes what it carries by about a grain along the flow (a rule of thumb, not looked up); a film over the grain's dimples is taken to do likewise (wet-spread.md, A2); low`,changes:`How soft an edge grows as its water runs: high, a stroke on a wet sheet gets a wide, pale rim the further it spreads, more so on rough paper; 0, it keeps the edge the brush gave it. Still water mixes nothing.`,experiment:`On a shiny wet sheet of cold press and one of hot press, draw one line of coffee each and photograph them at 5, 15 and 30 s with a ruler beside. Measure the rim, from full colour to a tenth of it, against how far the edge has moved: their slope on each paper is this number.`},basisWeightGPerM2:{group:`paper`,label:`the sheet's weight`,unit:`g/m²`,min:150,max:640,confidence:`sourced`,source:`the label`,changes:`With the thickness, how much water the sheet holds.`},thicknessMm:{group:`paper`,label:`the sheet's thickness`,unit:`mm`,min:.2,max:1.2,confidence:`inferred`,source:`Canson's 599 µm for the Arches Aquarelle base (paper.md [2])`,changes:`How much water the sheet holds: when it is full a wash stops soaking in.`,experiment:`A ruler on a block or a pad, over its count of sheets.`},fibreDensityGPerCm3:{group:`nature`,label:`the fibre wall's density`,unit:`g/cm³`,min:1.3,max:1.6,confidence:`sourced`,source:`cellulose (Niskanen, Paper Physics, 2008)`,changes:`What part of the sheet is not pore.`,tunable:!1},sorptivityMmPerSqrtS:{group:`paper`,label:`how fast the paper drinks (sizing slows it)`,unit:`mm/√s`,min:0,max:.02,confidence:`inferred`,source:`Cobb values and a painter's timing (paper.md [1, 13, 15]); low in the value`,changes:`How long a wash stays open.`,experiment:`1 g of water brushed level over 10 × 10 cm of dry paper; minutes until the shine goes: 5 is 0.005, 10 is 0.003, 20 is 0.0014.`},capillaryDiffusivitySatMm2PerS:{group:`paper`,label:`how fast water creeps through the wet sheet`,unit:`mm²/s`,min:.001,max:.1,confidence:`inferred`,source:`a 2 to 3 mm damp halo in 5 min`,changes:`The damp halo around a wash, where the next stroke will spread.`,experiment:`A wet stripe; after 5 min the halo's width against the light. Width² over the time: 2.5 mm is 0.02.`},capillaryDiffusivityExponent:{group:`paper`,label:`how much better wet paper wicks than damp`,unit:``,min:1,max:5,confidence:`sourced`,source:`Brooks and Corey, for a fibrous medium (paper.md)`,changes:`Makes the damp halo's edge sharp.`},grainRmsMm:{group:`paper`,label:`the grain's height`,unit:`mm`,min:0,max:.06,confidence:`inferred`,source:`30 to 130 µm peak to valley (grain.md); low`,changes:`Dry brush, granulation and how much water the pits hold back.`,experiment:`A lamp at 10° to the sheet, a macro photograph with a ruler. A shadow's length over 5.7 is the pit's depth; a quarter of that is the number.`},grainSpacingMm:{group:`paper`,label:`from one dimple to the next`,unit:`mm`,min:.1,max:4,confidence:`measured`,source:`Jorge's count on his cold press under a raking lamp, 2026-12-13; medium`,changes:`The size of granulation's dots and of a dry stroke's sparkle.`,experiment:`Count the dimples along 20 mm under a raking lamp.`},grainSkew:{group:`paper`,label:`pits under a plateau, or an even relief`,unit:``,min:-1.5,max:.5,confidence:`guess`,source:`a guess: pits under a connected plateau`,changes:`How much of the sheet a light brush touches.`,experiment:`The raking photograph: are the shadows separate pits in one lit plateau, and what share of the area is in shadow?`},airTemperatureC:{group:`room`,desk:`drying`,label:`the room's temperature`,unit:`°C`,min:5,max:40,confidence:`guess`,source:`a room`,changes:`Drying: 30 °C dries 1.8 times faster than 20.`,experiment:`A thermometer where he paints.`},relativeHumidity:{group:`room`,desk:`drying`,label:`the room's humidity`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`a room`,changes:`Drying time goes as 1 less this.`,experiment:`A hygrometer, or the day's weather.`},airSpeedMPerS:{group:`room`,desk:`drying`,label:`air moving over the sheet`,unit:`m/s`,min:0,max:5,confidence:`guess`,source:`still indoor air`,changes:`Drying: 1 m/s nearly doubles the rate.`,experiment:`A tray of water 20 × 20 cm on the scale where he paints: the model says 6 g lost an hour. More means moving air.`},tiltRightDownDeg:{group:`room`,desk:`tilt`,label:`the board's right side down`,unit:`°`,min:-45,max:45,confidence:`sourced`,source:`the painter's choice: flat until the slider moves`,changes:`Wet paint runs toward the lower side.`,tunable:!1},tiltNearDownDeg:{group:`room`,desk:`tilt`,label:`the board's near side down`,unit:`°`,min:-45,max:45,confidence:`sourced`,source:`the painter's choice: flat until the slider moves`,changes:`Wet paint runs toward the painter.`,tunable:!1},vapourDiffusivityMm2PerS:{group:`nature`,label:`how fast vapour spreads in air`,unit:`mm²/s`,min:15,max:35,confidence:`measured`,source:`CRC Handbook, 0.242 cm²/s at 293 K`,changes:`The humid air over a wash, so how much faster its edge dries.`,tunable:!1}},uo={bundlePoreSizeIndex:{group:`brush`,label:`how alike the gaps between the hairs are`,unit:`λ`,min:.5,max:8,confidence:`guess`,source:`Brooks and Corey's pore-size distribution index (Hydrology Paper 3, 1964): about 2 to 7 for their sands and glass beads, lower for media with a wider spread of pores; like hairs make like gaps. Set so a stroke after one dab on the towel is a normal one, a little drier (Jorge, 2026-12-13: "a dab on the towel would remove most of the excess water and leave it as if it was like half the water (and pigment)"); was 1, which turned a no. 8 thirsty at 0.47 full`,changes:`How a brush runs out along a stroke: higher keeps the film full for longer and then drags and breaks into dry brush over a shorter stretch; lower thins it from the start. The thirsty point, (1 + 225 Pa / p_e)^(-λ): 0.10 full for a no. 8 at 3.`,experiment:`A full no. 8 of coffee, weighed, one long stroke at 60 mm/s on dry cold press until it lays nothing, weighed again at the points where the stroke starts to lighten, to break on the grain and to stop: the fills at those points fix λ and p_e together.`},bundleConductanceMmPerSPerPa:{group:`brush`,label:`how easily water crosses the hairs`,unit:`mm/(s·Pa)`,min:.001,max:.05,confidence:`guess`,source:`calibrated to Jorge's strokes (T26): a full no. 8 of coffee lays 0.10 mm at 60 mm/s and runs 20 to 30 cm. It laid 0.03 to 0.04 before, after Oakley's weighed paint-out (surface-water.md, section 4), a brush painted right out; by the load a real one gives in 20 cm it would be about 0.25. Held there by the rule that a denser mix lays darker. Darcy with 0.6 R² for 70 µm hairs at 0.8 porosity over a 3 mm path gives 0.25 mm/(s·Pa) (brush.md [5]): this is a fourteenth of it, as from a point where the wet hairs clump (Bico [11])`,changes:`The film every stroke lays: what the hairs drain into the contact while it stands over a spot, so slow strokes bead and fast ones break.`,experiment:`A full no. 8 of coffee strength on dry cold press, three 10 cm strokes timed: 5 s, 1.7 s and 0.5 s (20, 60, 200 mm/s). Weigh the brush before and after each: the model gives about 0.14, 0.05 and 0.015 g. Or note the speed at which the bead stops and the stroke starts to break.`},hairLayerWaterMm:{group:`brush`,label:`the water a layer of hairs holds`,unit:`mm`,min:0,max:.07,confidence:`guess`,source:`one layer of 0.07 mm hairs with 0.4 of it gaps, the numbers behind the sable's stiffness`,changes:`How dark dry brush is, and how soon it is gone: the more a touch takes, the sooner those hairs run out.`,experiment:`A no. 8 of milk, blotted once, drawn in 20 cm strokes on cold press until nothing shows: how many strokes, and how dark the first is beside a painted swatch of the same milk.`},faceWaterShare:{group:`brush`,label:`the water in the hairs that lie on the paper`,unit:`share`,min:.01,max:1,confidence:`guess`,source:`a third of the head's length, a third of its depth there`,changes:`How far a dry brush goes: twice as much, about twice as far. At 1 the whole head feeds it, for metres.`,experiment:`A no. 8 of milk, blotted once, drawn in 20 cm strokes on cold press until nothing shows: count them.`},reachComplianceMmPerPa:{group:`brush`,label:`how far the hairs follow the grain down`,unit:`mm/Pa`,min:0,max:2e-4,confidence:`guess`,source:`set so a nearly dry brush at the mouse's press touches the top 40 % of cold press; a bundle 37 layers of hair thick by grain.md's one layer`,changes:`Dry brush or a filled stroke.`,experiment:`A drained brush on cold press, the sheet on the scale. Press harder stroke by stroke until the white specks stop: the pits' depth (0.1 mm) over that pressure.`},waterWickS:{group:`model`,label:`how long water takes to wick through the head`,unit:`s`,min:.01,max:5,confidence:`guess`,source:`Washburn's 2 µ L² / (γ r) over a no. 8's 23 mm of hair with 50 µm gaps`,changes:`How much less a brush holds of thick paint than of thin, from a pan or a swirl: milk and cream run out sooner.`,experiment:`Swirl the dry no. 8 in cream for one second and for ten, weigh each: the ratio of loads is the square root of the ratio of times while it is not full.`},bristleFrictionCoefficient:{group:`brush`,label:`the bristle tips' friction on the paper`,unit:``,min:.1,max:1.4,confidence:`guess`,source:`wet hair on hair 0.2 to 0.4 (docs/research/wet-into-wet.md, section 5)`,changes:`How hard the tips shear a dried deposit at a given press: past a grain's hold (300 Pa ultramarine, 5400 quinacridone) they wear it off.`,experiment:`A brush on wet paper on the kitchen scale: pull it sideways with a thread over the table's edge and a cup of water as weight; the weight that starts it over the scale's reading.`},abrasionPerStirLength:{group:`brush`,label:`how fast hard scrubbing wears a dried deposit`,unit:`per stirring length`,min:0,max:.1,confidence:`guess`,source:`set so ten hard passes take about a sixth of a dried ultramarine swatch; no measurement`,changes:`How much a dry or damp scrub at a hard press lightens a dried wash of a coarse pigment, per mm the brush travels.`,experiment:`Seven swatches dried a day; scrub ten strokes with a dry brush pressed hard, then ten with a damp one, blot, photograph. Darkness left over darkness before.`},tipWaterShare:{group:`brush`,label:`share of the brush's water in its tip`,unit:``,min:.02,max:.3,confidence:`guess`,source:`WetBrush keeps "a small amount of paint liquid" per bristle sample (wet-into-wet.md, "Literature check", question 5)`,changes:`How far a brush smears the wet paint it crosses: the trail is about f_t V / ((h + φ h_s) W), 50 mm for a full no. 8 at 60 mm/s.`,experiment:`A still-wet ultramarine stroke on cold press, crossed 5 s later by a loaded stroke of another colour at 60 mm/s that runs 60 mm past, photographed over a ruler: the length at which the ultramarine fades is proportional to this.`},tipSwapShare:{group:`brush`,label:`how much of the wet paint it crosses the tip mixes with`,unit:``,min:.2,max:1,confidence:`guess`,source:`half of what the footprint sweeps; 1 is full mixing (wet-into-wet.md, question 5)`,changes:`How much of a wet stroke's colour a crossing brush takes away from the crossing, and how strong the smear starts.`,experiment:`The same crossing: how much paler the first stroke is where the second crossed it, against beside it.`},tipRefillPerS:{group:`brush`,label:`how fast the belly refills the tip`,unit:`/s`,min:.05,max:1,confidence:`guess`,source:`tipping lasts a few strokes (brush.md; wet-into-wet.md, question 5)`,changes:`How long the tip keeps a colour it picked up, or the one it was tipped in, before the belly's colour comes back.`,experiment:`Load the brush with one colour, dip only its tip in a second, and count the strokes on dry paper until the second is gone.`},bristleDragShare:{group:`brush`,label:`the share of the hand's speed the bristles drag the wet film at`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`the liquid in the bundle moves with the hairs (IMPaSTo, Stuyck et al.; wet-into-wet.md, question 4); the film under them moves at half that`,changes:`How much of the wet paint a stroke crosses it carries along its path: at 1 a clear stroke at 50 mm/s carries a third of an ultramarine stroke 2 mm past its edge and a fifth 6 mm past (drag.test.ts); at 0 only the tip's swap, under a tenth.`,experiment:`A loaded clear stroke at 50 mm/s across a still-wet ultramarine stroke, photographed over a ruler: how far past the stroke's far edge the blue goes, against the model's.`},filmSplitShare:{group:`brush`,label:`share of the paint layer under the hairs left on the paper`,unit:`0–1`,min:.3,max:.7,confidence:`guess`,source:`film splitting: about half between like surfaces (Walker and Fetsko's f for printing ink); the layer from Reynolds' slider, 0.16 μ U L² / h² (Hamrock). Jorge, 2026-12-13: "as the consistencies get denser they should produce a DARKER value"`,changes:`How much thick paint a stroke lays: cream, which barely drains through the hairs, lays about this times the layer the hairs slide on; tea is nearly unchanged.`,experiment:`A full no. 8 of cream, one 10 cm stroke at 60 mm/s on a weighed card, weighed wet at once: the gain over the stroke's area is the film laid. The model lays about 0.03 mm (0.022 g); the ratio of the two scales this share.`},viscosityExponent:{group:`model`,label:`how much thicker paint gets as it is mixed stronger`,unit:``,min:0,max:20,confidence:`inferred`,source:`a fit to four estimates for ultramarine (Martin, Krieger-Dougherty; brush.md [24-26])`,changes:`Thick paint lays a thicker film slowly and less in a fast stroke: 1.4 × water at tea, 16 at milk.`,experiment:`Time a fixed volume of each mix draining through a pipette against water: the ratio of times is the ratio of viscosities.`},crowdedPaintFraction:{group:`model`,label:`the paint fraction past which thick paint thins when sheared`,unit:`share`,min:0,max:1,confidence:`guess`,source:`milk (1 to 3), the thickest mix that still flows as a liquid`,changes:`Where, between milk and cream, a stroke's film stops deepening so fast.`,experiment:`Stir milk and cream slowly, then fast, with a thin stick: the one that gets easier to stir as you speed up is past it.`},shearThinningIndex:{group:`model`,label:`how much of its thickness thick paint keeps when sheared`,unit:``,min:.1,max:1,confidence:`guess`,source:`calibrated so a full no. 8 of cream lays about 0.02 mm (Jorge, 2026-12-15: "the amount of water that the cream consistency leaves, way too much")`,changes:`How much paint cream takes up and lays; how far it runs stays about the same.`,experiment:`Weigh a full no. 8 of cream before and after one 9 cm stroke on cold press: the model gives about 0.02 g of water.`},fullContactPa:{group:`model`,label:`pressure at which the bristles touch all of a cell`,unit:`Pa`,min:10,max:1e3,confidence:`guess`,source:`numerical: a tenth of a light stroke's pressure`,changes:`How soft the rim of a stroke is.`,experiment:`None: a numerical softening of the patch's rim.`},stirLengthMm:{group:`brush`,label:`how far the bristles travel to stir up loose paint`,unit:`mm`,min:.2,max:5,confidence:`guess`,source:`the grain's spacing on cold press (wet-into-wet.md, step 3)`,changes:`How much of a wet wash one pass of the brush puts back into the water: what a damp brush lifts in one stroke, and how much a loaded one muddies.`,experiment:`A wet stroke, then one pass of a clean damp brush across it, and a blot. The share lifted in one pass at a slow and at a fast hand.`},stirSpeedMmPerS:{group:`brush`,label:`hand speed that loosens dried paint twice as fast`,unit:`mm/s`,min:5,max:100,confidence:`guess`,source:`a slow stroke; no measurement (wet-into-wet.md, step 3)`,changes:`How much scrubbing shortens the wait before a re-wetted, dried wash gives up colour.`,experiment:`A dried swatch, re-wet: count the passes of a damp brush that halve its darkness, slow against fast.`},rideLoadFactor:{group:`brush`,label:`how high the hairs ride on thick paint`,unit:``,min:.05,max:4,confidence:`guess`,source:`calibrated: a full brush of milk runs out about where one of coffee does (T28). A rigid plane slider whose film carries the whole load has 0.16 at most (Reynolds; Hamrock, Fundamentals of Fluid Film Lubrication); hairs rest on the paper's peaks too, so the film carries part of the press`,changes:`The layer the hairs slide on, √(k μ U 2R / P̄): how much milk and cream a stroke lays, and how fast a thick load runs out.`,experiment:`Strokes of milk and cream at 20 and 100 mm/s, the card weighed wet after each: the film should grow as √speed; its size against the model's scales k as the square.`}},fo={stiffnessPerAreaN:{group:`brush`,label:`how stiff the head is, per mm² of the belly`,unit:`N·mm²/mm²`,min:.05,max:10,confidence:`inferred`,source:`3800 hairs of 70 µm at 4 GPa, free to slide: EI 18 N·mm² for a no. 8 (physical-brush.md, step 1); ×4 either way`,changes:`How hard the bent hairs pull the tip after the ferrule, so how far the mark lags, and the press's force.`,experiment:`Press the no. 8 on a kitchen scale until the belly touches: 9 g is this value (0.085 N); twice the grams, twice the value.`},lateralStiffnessNPerMm:{group:`brush`,label:`how hard a section's sides resist spreading`,unit:`N/mm`,min:.003,max:.3,confidence:`guess`,source:`A section's sides yield a third of the radius to the paper's push at the default press; Chu and Tai give no value`,changes:`How much pressing widens the mark beyond the bend's spread, and how far a slanted drag stretches one side.`,experiment:`Press the loaded no. 8 on glass at two forces and photograph the footprint from below: the width that pressing adds at the same bend.`},internalFrictionNMm:{group:`brush`,label:`the friction between the hairs and the water in them`,unit:`N·mm`,min:0,max:.1,confidence:`sourced`,source:`Baxter and Lin's upper value for their joint friction (physical-brush.md [4])`,changes:`How slowly a bent head straightens when the hand lets go.`,experiment:`Film a stroke's lift from the side at 240 fps: the frames the head takes to straighten (physical-brush.md, check 2).`},waterMlPerCm3:{group:`brush`,label:`how much water the hair holds, for the head's size`,unit:`mL/cm³`,min:.02,max:2,confidence:`measured`,source:`Oakley's weighed sable rounds, 0.53 to 0.58 of width × thickness × length (fibres.md [2]); the load is then × runShare, calibrated (description.ts)`,changes:`How far a load paints, and how full the brush is sets the film it lays.`,experiment:`Weigh the jar before and after ten loads painted out, to 0.01 g: a tenth of the loss is what one load gives. Then the brush dry and loaded: what it holds.`},brushEntryPressurePa:{group:`brush`,label:`how hard the hairs hold their water`,unit:`Pa`,min:50,max:1e3,confidence:`inferred`,source:`Jurin's height for a fibre array and Oakley's 21 µm film (brush.md [5, 1]); low, range 100 to 500`,changes:`The film a stroke lays as the brush empties, and when the brush starts to lift.`,experiment:`Paint a no. 8 out in steps, weighing it; at each step touch the upright point to a drop. The fill s at which it first drinks: p_e = 225 Pa / (s^(−1/λ) − 1).`},splitSaturation:{group:`brush`,label:`how drained the brush is when its hairs split`,unit:`of full`,min:.1,max:.9,confidence:`inferred`,source:`Oakley: 37 to 46 % of the water left when the hairs split; the top of it, since a pressed no. 8 gives its last paint at 0.41 (was 0.4: it stopped painting before it split)`,changes:`Where along a stroke the mark breaks into streaks.`,experiment:`Weigh the loaded no. 8, paint until the mark first breaks into streaks, weigh it again: the share left.`},cohesionGoneSaturation:{group:`brush`,label:`how drained the brush is when its clumps are fully apart`,unit:`of full`,min:.02,max:.6,confidence:`guess`,source:`Where a pressed no. 8 turns thirsty, so its driest marks are a split head's; was 0.2`,changes:`How quickly the streaks open into dry brush after the split.`,experiment:`As for the split: weigh the brush where the gaps between the streaks are fully dry paper.`}},po={diameterUm:{group:`paint`,label:`the grain's size`,unit:`µm`,min:.01,max:20,confidence:`measured`,source:`makers' datasheets for four (pigment.md [8, 11, 15, 20]); guesses for PR209, PBr7, PW6`,changes:`How fast it sinks (as the square) and what flow moves it: settling or staining.`,experiment:`A thin wash 10 mm deep in a clear glass, timelapse: 10 mm over the time the top takes to clear is the speed (31 min for burnt sienna).`},flocDiameterUm:{group:`paint`,label:`the size of the clumps it sinks as`,unit:`µm`,min:1,max:100,confidence:`guess`,source:`5 to 50 times the grain (Handprint, grain.md [20]); nobody gives a size`,changes:`Ultramarine sinks nine times faster than its grain: granulation.`,experiment:`The glass test: 10 mm of ultramarine wash clears in 7.5 min with these flocs, 70 without. A speed v gives d = 10 µm × √(v / 22 µm/s).`},densityGPerCm3:{group:`paint`,label:`how heavy the grain is`,unit:`g/cm³`,min:1.1,max:8,confidence:`measured`,source:`datasheets for four (pigment.md [8, 13, 16, 20]); PR209 by its class; Handprint for PBr7, PW6`,changes:`How fast it sinks, linearly, and what flow moves it.`,experiment:`Research: suppliers' sheets. The glass test covers what the simulation needs.`},staining:{group:`paint`,label:`staining`,unit:`0–1`,min:0,max:1,confidence:`sourced`,source:`Handprint's staining rating over 4, the mean across brands (parameter-values.md, section 3); brands differ by up to two points`,changes:`The share soaking water carries into the fibres; it also slows lifting.`,experiment:`Seven swatches dried a day; wet half of each, scrub ten strokes with a damp brush, blot, photograph. Darkness left over darkness before.`},vehicleActivity:{group:`paint`,label:`how strongly its paint bleeds into clear water`,unit:`× a plain paint`,min:.3,max:5,confidence:`guess`,source:`1 for every paint; the finest pigments carry the most dispersant (Handprint, via wet-into-wet.md, step 4)`,changes:`How fast this paint's dispersant covers a fresh surface, so how far it shoots wet into wet.`,experiment:`The bleed test, pigment against pigment at one strength: the fronts' distances at 5 s, squared, are in the ratio of the activities.`},tubePaintGPerL:{group:`paint`,label:`pigment in a litre of its tube paint`,unit:`g/L`,min:100,max:3e3,confidence:`inferred`,source:`Handprint's pigment share of the tube's volume times the density (parameter-values.md, section 3): 240 (quinacridone) to 2070 (lunar black)`,changes:`The mass a stroke of a given mix lays, and how thick a load of it is.`,experiment:`A tube weighed, dried and weighed again, then the residue ashed: the pigment's share by mass, times the paint's density.`},transparency:{group:`paint`,label:`how transparent its paint is`,unit:`0–4`,min:0,max:4,confidence:`sourced`,source:`Handprint's transparency rating, Daniel Smith's paint where rated (pigment.md [5])`,changes:`Nothing at run time: the scattering is fitted to it (colour/fit.ts). An opaque paint covers what lies under it, a transparent one glazes.`,experiment:`A swatch of each across a black stripe: what shows over the black against over the white.`},absorptionM2PerG:{group:`paint`,label:`how strongly a gram absorbs, at its strongest band`,unit:`m²/g`,min:.001,max:2e3,confidence:`inferred`,source:`Fitted so a masstone (tube paint brushed 15 µm deep) is as dark as Handprint's value range says (colour/fit.ts; colour.md)`,changes:`How dark a gram of it paints: its tinting strength. The spectral shape is Golden's measured reflectance.`,experiment:`A masstone and a coffee swatch of each beside a grey scale, read in L*.`},scatteringM2PerG:{group:`paint`,label:`how strongly a gram scatters`,unit:`m²/g`,min:1e-4,max:1,confidence:`inferred`,source:`Fitted so a wash of 4 g/m² shows over black as much as its transparency rating says (colour/fit.ts; colour.md)`,changes:`How much it covers what lies under it and how chalky a thick layer turns.`,experiment:`A swatch of each across a black stripe: what shows over the black against over the white.`},driedScatterShare:{group:`paint`,label:`the white light its dried surface sends back`,unit:`0–1`,min:0,max:.3,confidence:`inferred`,source:`Fitted so a dried masstone is as near as it can be to Handprint's measured average for the pigment (colour/fit.ts; colour.md, "The dried surface"); a smooth surface of index 1.5 sends back 0.04`,changes:`How much paler and duller the paint gets as it dries.`,experiment:`A masstone photographed with a grey card while it shines, and again dry: the light the darkest channel gained.`}},mo={liftRatePerS:{group:`model`,label:`how fast flowing water frees a loose deposit`,unit:`1/s`,min:0,max:2,confidence:`guess`,source:`from the share of the water's speed a settled bed moves at, 0.15 to 0.45 (wet-into-wet.md, section 4); range 0.1 to 2`,changes:`How much of a just-settled pigment travels with water that runs through it; a set deposit holds whatever this is.`,experiment:`A stroke of ultramarine on a sheet tilted 10°, then at once a bead of clear water run down across it. Film it. The colour's travel over the water's travel is k / (k + v / h): a third says 0.4 /s.`},gumReleaseTimeS:{group:`model`,label:`how long water takes to loosen dried paint`,unit:`s`,min:1,max:60,confidence:`guess`,source:`a few seconds: a glaze survives one light stroke and not three (wet-into-wet.md, section 3)`,changes:`How long water must stand on a dried wash before it gives up colour, and how much a quick glaze disturbs the layer under it.`,experiment:`A swatch dried an hour. Lay still drops of water on it for 2, 5, 15 and 60 s, then press a tissue once on each. The wait at which the lifted spot is half as pale as the 60 s one.`},gumSetTimeS:{group:`model`,label:`how long the gum takes to set on drying paper`,unit:`s`,min:.1,max:60,confidence:`guess`,source:`water diffuses at about 1e-10 m²/s in gum this thick, so a 10 µm film evens out in L² / D = 1 s; no measurement of gum on paper found`,changes:`How soon a stroke on dry paper stops moving as the next touch wets it.`,experiment:`One quick, nearly dry stroke on dry paper, crossed by a wet one after 0.5, 1, 2, 5 and 15 s. Where the crossing no longer carries the first colour along, the gum has set.`},peakDrainS:{group:`model`,label:`how long paint drains off the grain's peaks`,unit:`s`,min:1,max:3600,confidence:`guess`,source:`about the minute a stroke's water stands on cold press; the film left goes as 1 / √t, so four times longer halves it`,changes:`How much thick paint stays on the paper's tops: less time leaves a thicker coat there, more lets it run into the pits. Tea and coffee hardly change.`,experiment:`A stroke of cream titanium white over a dry dark wash on cold press, dried and photographed close: how much of the dark shows on the tops of the grain.`},driedVeilShare:{group:`model`,label:`how much of the drying veil shows`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`By eye: Jorge, 2026-12-16, dried paint looked too dull. 1 is the veil as fitted to Handprint's dried swatches (colour.md)`,changes:`How dull and pale thick paint turns as it dries: 0 keeps the wet colour, 1 is as measured.`,experiment:`None: an artistic choice. A painter compares a thick swatch wet and dry with the screen.`},poreBlockMm:{group:`model`,label:`dried paint that keeps a new stain out of the paper`,unit:`mm`,min:5e-5,max:.02,confidence:`guess`,source:`grains 1 µm across lie side by side over the whole sheet 2/3 of that thick, and the gum fills between them`,changes:`How much of a glaze over dry paint stays on top of it: lower keeps more there, higher lets it sink into the paper under the old paint.`,experiment:`Quinacridone at tea strength over dry hansa yellow at tea, milk and cream, and over bare paper, dried, then scrubbed with a clean wet brush: what is left of the red is its stain in the paper, against the stain on bare paper.`},flocSolidFraction:{group:`model`,label:`how much of a clump is pigment`,unit:`0–1`,min:.05,max:1,confidence:`guess`,source:`a loose clump, from a fractal estimate`,changes:`With the clump's size squared, how fast a flocculating pigment sinks.`,experiment:`The glass test settles the product with the floc's diameter squared; the split does not matter to the simulation.`},restingShearFactor:{group:`model`,label:`the pull a resting grain resists`,unit:``,min:0,max:1,confidence:`guess`,source:`Goldman's drag on a sphere at a wall (pigment.md [27]); the friction coefficient 1 is a guess`,changes:`The shear under which a deposit stays put: a thin level film lifts nothing.`,experiment:`Research: the critical shear for fine sediment. No desk experiment.`}},ho={hairMm:{group:`brush`,label:`the head's length out of the ferrule`,unit:`mm`,min:5,max:50,confidence:`sourced`,source:`one maker's size chart (brush.md [2]); the mop a guess`,changes:`The wet hair's weight over the contact: the fill under which the brush takes water back.`,experiment:`A ruler on his own brushes.`},bellyMm:{group:`brush`,label:`the head's width`,unit:`mm`,min:1,max:20,confidence:`sourced`,source:`one maker's size chart (brush.md [2]); the mop a guess`,changes:`The stroke's width.`,experiment:`A ruler on his own brushes.`},thicknessShare:{group:`brush`,label:`the head's thickness over its width`,unit:`× width`,min:.05,max:1,confidence:`sourced`,source:`a round is round: 1`,changes:`How stiff the head is for its width, and how deep it reaches when it lies.`,experiment:`A ruler on his own brushes, across and along the ferrule.`},bellyShare:{group:`brush`,label:`where the belly is, along the head from the ferrule`,unit:`0–1`,min:.05,max:.9,confidence:`guess`,source:`a round's widest part, about a third of the head down`,changes:`How fast the stroke widens as the brush comes down, and how long its pointed ends are.`,experiment:`Photograph the loaded, tapped no. 8 from the side beside a ruler: the widest point's distance from the ferrule over the head's length.`},endWidthShare:{group:`brush`,label:`how wide the head is at its end`,unit:`of the belly`,min:0,max:6,confidence:`inferred`,source:`The brush's outline: a round ends in a point, a flat in an edge`,changes:`What the end lays: a point's line, an edge's band, or past 1 a fan's.`,experiment:`Lay the dry brush on a ruler: its width at the end over its width at the ferrule.`},pointRadiusMm:{group:`brush`,label:`half of what the point touches`,unit:`mm`,min:.1,max:2,confidence:`guess`,source:`a round's point touches 0.3 to 1 mm across (as the blob's)`,changes:`The thinnest line, where a stroke lands and lifts.`,experiment:`Touch the loaded point on dry paper as lightly as he can, photograph the dot beside a ruler. Half its width.`}},go={streakCount:{group:`brush`,label:`how many clumps a drained head splits into`,unit:`clumps`,min:1,max:8,confidence:`inferred`,source:`Jorge: a drained round splits into 3 to 5 clumps`,changes:`How many streaks a dry-brush mark has.`,experiment:`Count the streaks at the end of a stroke painted out with the no. 8, on a few strokes.`},wetHold:{group:`brush`,label:`how far water draws the clumps together, soaked`,unit:`share`,min:0,max:1,confidence:`guess`,source:`a soaked round closes to a point: 1; a fan is bound spread, so its hairs stay apart: 0.4 by eye`,changes:`Under 1 the brush always paints in streaks, loaded or dry; at 0 the gaps run as far up the head as they can.`,experiment:`Photograph a fan brush soaked and shaken once: how far up from the tips the gaps run, over the hair's length.`}},_o={pointRadiusMm:{group:`brush`,label:`half of what the point touches`,unit:`mm`,min:.1,max:2,confidence:`guess`,source:`a round's point touches 0.3 to 1 mm across`,changes:`The thinnest line a round can draw.`,experiment:`Touch the loaded point on dry paper as lightly as he can, photograph the dot beside a ruler. Half its width.`},flatSpread:{group:`brush`,label:`how far the belly spreads, pressed flat`,unit:`× belly`,min:1,max:2.5,confidence:`guess`,source:`1.3 to 1.6 times the belly's width`,changes:`The widest stroke, and through the contact's area the pressure and the squeeze.`,experiment:`Press a no. 8 flat and pull a stroke. Its width over the belly's (expect 8 mm over 5.6).`},flatStretch:{group:`brush`,label:`how much longer than wide the contact is, pressed flat`,unit:``,min:0,max:4,confidence:`guess`,source:`the head laid along the stroke`,changes:`The contact's area, so how long a spot stays under the brush.`,experiment:`Stamp the brush flat once and lift it. The print's length over its width, less 1.`},squeezedFraction:{group:`brush`,label:`the share of its water a flat press squeezes out`,unit:`0–1`,min:0,max:.5,confidence:`guess`,source:`tuned once in the app: at 0.25 a no. 8 left a pool 1.8 mm deep (2026-12-13)`,changes:`The pool where a stroke touches down.`,experiment:`Weigh a small plate. Load and tap the no. 12, stamp it flat on the plate five times (reload each time), weigh again. A fifth of the gain over 1.1 g: 0.055 g a stamp is 0.05.`}},vo={frictionCoefficient:{group:`brush`,label:`the friction of wet hair on the paper`,unit:``,min:.05,max:1.5,confidence:`guess`,source:`within Baxter and Lin's 0.3 to 0.5 and Baxter and Govindaraju's 0.75 (physical-brush.md [4, 5])`,changes:`How long the tip sticks before it slides, and how far it trails: the lag and the rounded corners.`,experiment:`A steady stroke with one 90° turn: how far past the corner the mark's outer edge runs before it turns (physical-brush.md, check 4).`},bendExponent:{group:`model`,label:`the bend springs' exponent`,unit:``,min:1.5,max:3,confidence:`sourced`,source:`Chu and Tai's κ θ^m with m = 2 (they also use 3) (physical-brush.md [2])`,changes:`How the head resists a sharp bend against a gentle one: at 3 it bends evenly, at 2 at the heel.`,experiment:`Photograph the loaded no. 8 pressed on glass from the side at three heights (physical-brush.md, check 1): the bend's shape against the side view's.`},wetAdhesionN:{group:`brush`,label:`how hard wet hairs cling to the paper`,unit:`N`,min:0,max:.03,confidence:`guess`,source:`200 Pa over a belly node's footprint, so the lying hairs touch; the true adhesion is unknown`,changes:`Whether the lying tip lays its film everywhere, and how hard the tip sticks.`,experiment:`Research: the adhesion of a wet bundle on sized paper. None found.`},bendSpreadSlope:{group:`brush`,label:`how much a bent head spreads`,unit:`per rad`,min:0,max:2,confidence:`inferred`,source:`Calibrated so a no. 8 pressed with the pen's full force lays 1.45 × its belly (blob flatSpread's guess); Chu and Tai's rest length grows linearly with the bend`,changes:`How wide a pressed stroke is, and how fast it widens with the press.`,experiment:`Press the loaded no. 8 on glass at four heights and photograph the footprint from below; fit the width against the bend (Karimov's w(z)).`},widthStiffnessPower:{group:`brush`,label:`how much stiffer a wide head bends along its width`,unit:`power`,min:0,max:2,confidence:`guess`,source:`Width over thickness to this power: 0 for hairs that slide freely, 2 for a head stuck together as a beam`,changes:`How a flat pulled along its edge trails, and how far it stands on its corner before it lies down. Nothing for a round.`,experiment:`Press the wet flat on a kitchen scale by the same 5 mm, once flat and once on its narrow side: the power is log(force ratio) / log(width / thickness).`},squeezedFraction:{group:`brush`,label:`the share of its water a flat press squeezes out`,unit:`0–1`,min:0,max:.5,confidence:`guess`,source:`as the blob's, against the head's whole outline laid flat`,changes:`The pool where a stroke touches down.`,experiment:`Weigh a small plate. Load and tap the no. 12, stamp it flat on the plate five times (reload each time), weigh again. A fifth of the gain over 1.1 g: 0.055 g a stamp is 0.05.`},contactShrink:{group:`model`,label:`how far a section sinks into the paper`,unit:`× radius`,min:.1,max:1,confidence:`guess`,source:`Chu and Tai's shrunk section, at half the radius (physical-brush.md, step 2)`,changes:`How wide the mark is for one bend: the outer hairs that spread on the paper.`,experiment:`Press the loaded no. 8 on glass at its ordinary press: the footprint's width from below over the belly's width from the side.`},contactPenaltyNPerMm:{group:`model`,label:`how stiffly the paper holds the hairs up`,unit:`N/mm`,min:.5,max:50,confidence:`guess`,source:`numerical: under 0.1 mm of extra sinking at 0.3 N with today's hair; it goes with the fibre's stiffness`,changes:`Nothing a painter sees, while it is stiff enough.`,experiment:`Numerical: halve and double it on brush-press-ramp; the mark should not change.`},frictionSmoothingMm:{group:`model`,label:`the slip friction is smoothed over`,unit:`mm`,min:.001,max:.1,confidence:`guess`,source:`as incremental potential contact smooths its friction (physical-brush.md [16])`,changes:`How far a stuck tip creeps in one sample.`,experiment:`Numerical: a tenth of it on brush-push-pull; the mark should not change.`}},yo={pressDepth:{group:`hand`,desk:`press`,label:`how far a held mouse button presses the brush`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`a mouse has no pressure: toward the belly, not flat`,changes:`Every mouse stroke is painted at this one press: its width, its squeeze, its reach into the grain.`,experiment:`Ten ordinary strokes with a no. 8 on paper, measure the width: 5.3 mm is 0.6, 3.1 mm is 0.3, 8 mm is 1.`},pressS:{group:`hand`,label:`the time to press a brush flat, or to lift it`,unit:`s`,min:.05,max:5,confidence:`guess`,source:`a hand's pace`,changes:`How a stroke swells at its start and tapers at its end.`,experiment:`Film his hand pressing a brush flat at his usual pace, count the frames.`},lightPressurePa:{group:`hand`,label:`the pressure under the point at a light touch`,unit:`Pa`,min:0,max:2e3,confidence:`guess`,source:`a light touch; no measurement found (brush.md, "Unknown")`,changes:`How deep a light stroke reaches into the grain.`,experiment:`Research: too light for a kitchen scale (0.01 g). None found.`},flatPressurePa:{group:`hand`,label:`the peak pressure with the brush pressed flat`,unit:`Pa`,min:500,max:2e4,confidence:`guess`,source:`a brush pressed flat with about 0.3 N`,changes:`Whether a stroke breaks on the grain or fills it.`,experiment:`Paint on a sheet lying on the kitchen scale: grams in a flat press and in an ordinary stroke. Force is grams × 0.0098 N; the peak is twice the force over the print's area. The model says 20 g flat and 4 g ordinary with a no. 8.`},lowerS:{group:`hand`,label:`the time to lower the brush to its press`,unit:`s`,min:.02,max:2,confidence:`guess`,source:`no measurement found (physical-brush.md, "Height and press")`,changes:`How long the pointed start of a stroke is: about its speed times this.`,experiment:`Film an ordinary stroke from the side at 240 fps: the frames from the first touch to the full press (physical-brush.md, check 2).`},liftS:{group:`hand`,label:`the time to lift the brush off the paper`,unit:`s`,min:.02,max:2,confidence:`guess`,source:`no measurement found (physical-brush.md, "Height and press")`,changes:`How long the taper and the flick at a stroke's end are.`,experiment:`The same film: the frames from the lift's start to the tip leaving the paper.`},pressLowering:{group:`hand`,desk:`press`,label:`how far a held button lowers the brush past its first touch`,unit:`× head`,min:.02,max:.8,confidence:`guess`,source:`half the head: a no. 8 stroke about 4.6 mm wide, near the blob's ordinary press`,changes:`Every mouse stroke's press: its width, its force, how far the tip trails.`,experiment:`Ten ordinary strokes with a no. 8, filmed from the side: how far the ferrule comes down after the point first touches, over the head's 23 mm.`},tiltDeg:{group:`hand`,desk:`lean`,label:`how far the handle leans from upright`,unit:`°`,min:5,max:70,confidence:`guess`,source:`a round held at a slant (physical-brush.md, "Tilt")`,changes:`How far ahead of the hand the mark lies, and how differently pulled and pushed strokes come out.`,experiment:`Photograph his hand from the side mid-stroke: the handle's angle from the vertical.`},tiltTowardDeg:{group:`hand`,desk:`hand`,label:`which way on the sheet the handle leans`,unit:`°`,min:0,max:360,confidence:`guess`,source:`toward a right hand, below and to the right (0° right, 90° down)`,changes:`Which strokes are pulled (toward it) and which pushed.`,experiment:`Photograph his hand from above mid-stroke: the handle's direction on the sheet.`},penFullForceN:{group:`hand`,label:`the force of a pen's full pressure on the brush`,unit:`N`,min:.02,max:1,confidence:`guess`,source:`a no. 8 pressed flat with about 0.3 N (physical-brush.md, "Step 1")`,changes:`How hard a pen presses the physical brush: how wide its strokes come out at each pressure.`,experiment:`Press the loaded no. 8 on the kitchen scale as hard as his heaviest stroke, until the head lies flat: the grams × 0.0098 N.`},wellExchangedFraction:{group:`hand`,label:`how much of the brush's water a swirl in a well swaps`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`most of it; the rest carries the last colour over`,changes:`How much of the last colour the next strokes carry.`,experiment:`Two swatches, one photograph: a wet brush swirled in a well as he does, and a dry brush dipped in the same well. The first swatch's darkness over the second's.`},swirlS:{group:`hand`,label:`how long a swirl in the well lasts`,unit:`s`,min:.1,max:10,confidence:`guess`,source:`a turn or two of the brush in the well`,changes:`How full a brush of thick paint comes out of the well (Washburn); water and tea fill whatever it is.`,experiment:`Time a few of his own swirls in a well, from the first touch to lifting.`},withdrawalMmPerS:{group:`hand`,label:`how fast the brush is drawn out of a pool`,unit:`mm/s`,min:1,max:200,confidence:`guess`,source:`a head lifted out of a well in about a second (Landau-Levich-Derjaguin's coat grows as its 2/3 power)`,changes:`How much thick paint the head carries out of the plate or a well: the dark start of a stroke of cream.`,experiment:`Film his hand lifting a no. 8 out of a well beside a ruler, and weigh the brush before and after a dip in cream.`},jarExchangedFraction:{group:`hand`,label:`how much a rinse in the jar swaps out`,unit:`0–1`,min:0,max:1,confidence:`guess`,source:`a rinse leaves a trace`,changes:`The trace of colour left after a rinse.`,experiment:`Rinse a loaded brush once as he does and paint it out beside an unrinsed swatch. 1 less the darkness ratio.`}},bo={waterParts:{group:`paint`,label:`parts of water to one of tube paint`,unit:`parts`,min:0,max:400,confidence:`guess`,source:`calibrated to Jorge's eye on dried swatches (T26); no source gives a ratio (brush.md, "Paint consistency")`,changes:`How dark a stroke is, and how thick the paint.`,experiment:`Mix tea, coffee, milk and cream on the scale as he would: grams of tube paint, then grams of water.`}},xo=(e,t)=>Object.entries(t).map(([t,n])=>({tunable:n.desk===void 0,...n,of:e,key:t})),So=[...xo(`WaterParams`,lo),...xo(`ContactParams`,uo),...xo(`Fibre`,fo),...xo(`Pigment`,po),...xo(`PigmentParams`,mo),...xo(`BrushShape`,ho),...xo(`BrushClumps`,go),...xo(`BlobShape`,_o),...xo(`HeadParams`,vo),...xo(`HandParams`,yo),...xo(`Consistency`,bo)],Co=e=>So.filter(t=>t.of===e),wo=[`Fibre.brushEntryPressurePa`,`HandParams.flatPressurePa`,`ContactParams.reachComplianceMmPerPa`,`BlobShape.squeezedFraction`,`ContactParams.tipWaterShare`,`Pigment.flocDiameterUm`,`PigmentParams.flocSolidFraction`,`WaterParams.sorptivityMmPerSqrtS`,`Consistency.waterParts`,`Pigment.tubePaintGPerL`,`WaterParams.grainRmsMm`,`PigmentParams.liftRatePerS`,`Pigment.staining`],To=(e,t,n)=>t===null?`${e}.${n}`:`${e}[${t}].${n}`,Eo=e=>Object.entries(e).filter(e=>typeof e[1]==`number`),Do=new Set(Eo(ae[0]).map(([e])=>e));function Oo(e,t,n){let r=Co(e===`PaperSheet`?`WaterParams`:e);return Eo(t).flatMap(([t,i])=>{let a=r.find(e=>e.key===t);return!a||e===`WaterParams`&&Do.has(t)?[]:[{id:To(e,n,t),of:e,instance:n,description:a,default:i}]})}var ko=e=>{let t=wo.indexOf(`${e.description.of}.${e.description.key}`);return t<0?wo.length:t},Ao=[...xa.flatMap(e=>[...Oo(`BrushShape`,e.shape,e.name),...Oo(`BrushClumps`,e.clumps,e.name)]),...Qt.flatMap(e=>Oo(`Fibre`,e,e.name)),...Oo(`BlobShape`,wa,null),...Oo(`HeadParams`,eo,null),...Oo(`ContactParams`,$t,null),...Oo(`HandParams`,Ji,null),...Be.flatMap(e=>Oo(`Consistency`,e,e.name)),...j.pigments.flatMap(e=>Oo(`Pigment`,e,e.name)),...Oo(`PigmentParams`,j,null),...ae.flatMap(e=>Oo(`PaperSheet`,e,e.name)),...Oo(`WaterParams`,Y,null)].map((e,t)=>({slot:e,k:t})).sort((e,t)=>ko(e.slot)-ko(t.slot)||e.k-t.k).map(({slot:e})=>e),jo=new Map(Ao.map(e=>[e.id,e]));function Mo(e){let t=jo.get(e.replace(/^Fibre\[hair\]/,`Fibre[sable]`));if(t)return[t];let n=/^(RoundBrush|HeadParams|BrushParams)(?:\[(.+)\])?\.(\w+)$/.exec(e);if(!n)return[];let[,,r,i]=n;return Ao.filter(e=>e.description.key===i&&(!r||e.instance===r)&&(e.of!==`Fibre`||e.instance===Qt[0].name)&&[`BrushShape`,`BrushClumps`,`Fibre`,`ContactParams`].includes(e.of))}var No=e=>Object.fromEntries(Object.entries(e).flatMap(([e,t])=>Mo(e).map(e=>[e.id,t]))),Po=(e,t)=>e.description.tunable&&typeof t==`number`&&Number.isFinite(t)&&t>=e.description.min&&t<=e.description.max;function Fo(e){let t=No(e),n=(e,n,r)=>{let i={...n};for(let[a]of Eo(n)){let n=jo.get(To(e,r,a)),o=n&&t[n.id];n&&Po(n,o)&&(i[a]=o)}return i},r=new Map(Qt.map(e=>[e.name,n(`Fibre`,e,e.name)]));return{water:n(`WaterParams`,Y,null),papers:ae.map(e=>n(`PaperSheet`,e,e.name)),contact:n(`ContactParams`,$t,null),pigments:{...n(`PigmentParams`,j,null),pigments:j.pigments.map(e=>n(`Pigment`,e,e.name))},brushes:xa.map(e=>({name:e.name,shape:n(`BrushShape`,e.shape,e.name),clumps:n(`BrushClumps`,e.clumps,e.name),fibre:r.get(e.fibre.name)})),fibres:[...r.values()],shape:n(`BlobShape`,wa,null),head:n(`HeadParams`,eo,null),hand:n(`HandParams`,Ji,null),mixes:Be.map(e=>n(`Consistency`,e,e.name))}}function Io(e,t){let n=(e,t)=>e.find(e=>e.name===t),r=(e,t,n)=>{if(!t||!n)return e;let r=t,i=n;return Object.entries(e).every(([e,t])=>t===r[e])?n:Object.fromEntries(Object.entries(e).map(([e,t])=>[e,t===r[e]?i[e]:t]))},i=n(xa,e.name),a=n(t.brushes,e.name),o=e.fibre.name;return{name:e.name,shape:r(e.shape,i?.shape,a?.shape),fibre:r(e.fibre,n(Qt,o),n(t.fibres,o)),clumps:r(e.clumps,i?.clumps,a?.clumps)}}var Lo=`${qi}\n${Vi}\nconst bandVecs = 3u;\nconst pigmentCount = ${A}u;\nconst maxPigments = 12u;\n${Li}`,Ro=`${Lo}\n${Ri}`,zo=[{field:`surfaceWaterMm`,label:`water on the paper`,unit:`mm`,fullAt:1},{field:`paperWaterMm`,label:`water in the paper`,unit:`mm`,fullAt:0},{field:`suspendedPigmentGPerM2`,label:`pigment in the water`,unit:`g/m²`,fullAt:4},{field:`depositedPigmentGPerM2`,label:`pigment on the paper`,unit:`g/m²`,fullAt:4},{field:`paperPigmentGPerM2`,label:`pigment in the paper`,unit:`g/m²`,fullAt:4},{field:`airHumidityRise`,label:`humid air above the paper`,unit:`0–1`,fullAt:1},{field:`vehicleGPerM2`,label:`the paint's vehicle`,unit:`g/m²`,fullAt:2}],Bo=(e,t)=>Math.min(t,Math.max(1,e)),Vo=20;async function Ho(t,r){let{widthMm:i,heightMm:c,cellMm:l}=r;n(l);let u={nx:Math.round(i/l),ny:Math.round(c/l),cellMm:l},d={...Y,...r.params},f=e=>{if(e.pigments.length!==A)throw Error(`${e.pigments.length} pigments given, the palette has ${A}`);return e},p={brush:{...tn,...r.brush},pigments:f({...j,...r.pigments})},m=r.stack??Fn,h=r.activeTiles??!0;zr(m,kn);let g=Ir(t),v=e=>{for(let t of e.resources??[])g.has(t.name)||g.addResource(t);for(let t of e.fields)if(!g.has(t.name))g.addField(t,u);else if(g.fields().find(e=>e.spec.name===t.name).spec.valuesPerCell!==t.valuesPerCell)throw Error(`field "${t.name}" changed its values per cell`)};v(m);let y=()=>Nr(u,g.fields().map(e=>e.spec),g.resources());for(let e of s)g.has(e.name)||g.addResource(e);g.has(`vehicleGPerM2`)||g.addField(V,u),g.has(`depositSetFraction`)||g.addField(F,u),g.has(`surfaceCoverage`)||g.addField(U,u);let b=t.createTexture({label:`grain`,size:[512,512],format:`rg32float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}),S=t.createTexture({label:`grain mips`,size:[512,512],mipLevelCount:6,format:`rgba16float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING}),D=t.createTexture({label:`floc mips`,size:[512,512],mipLevelCount:6,format:`rgba16float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING}),O=Vt(t,`${Vi}\n${Hi}`,`grainMips`,[`base`,`half`]),ee=()=>{},te=0,k=new Float32Array,ne=()=>{let e=_(d,l);te=e.plateauMm,k=e.heightMm,t.queue.writeTexture({texture:b},x(e),{bytesPerRow:4096},[512,512]),t.queue.writeBuffer(g.buffer(a),0,e.heightMm),t.queue.writeBuffer(g.buffer(o),0,e.sortedMm),ee()},M=Kr(t,g,m,kn,jr,u,d,p),re=g.buffer(`surfaceWaterMm`),ie=g.buffer(`paperWaterMm`),N=on(),I=null,L=[`depositedPigmentGPerM2`,`pitPigmentGPerM2`],R=Jr(t,{surfaceWaterMm:re,paperWaterMm:ie,vehicleGPerM2:g.buffer(B),depositSetFraction:g.buffer(P),surfaceCoverage:g.buffer(H),deposits:L.every(e=>g.has(e))?{evenGPerM2:g.buffer(L[0]),pitGPerM2:g.buffer(L[1]),pigmentCount:A}:null},u.nx*u.ny,d,e=>{N.addReading(e.stepIndex,e.maxVehiclePullMm4PerS2),e.stepIndex>(I?.stepIndex??-1)&&(I=e)});g.has(`surfaceStepStats`)||g.addResource(T);let z=null,W=Gt(t,`surface stats`,g.buffer(w),16,(e,t)=>{t>(z?.step??-1)&&(z={step:t,transportSubsteps:new Uint32Array(e.buffer)[0]})}),G=null,ae=async()=>{!G&&g.has(`brushLoad`)&&(G=await qt(t,g.buffer(je)))},oe=ae(),K=[],q=null,se=null,J=!0,ce=()=>{g.has(`brushLoad`)&&t.queue.writeBuffer(g.buffer(je),Pe(A)*4,new Float32Array(2+A))},X=[],ue=null,fe=0,me=null,Z=0,Q=-1,ge=0,_e=!0,ve=e=>sn(e,Rr(m.stages,kn),kn,{cellMm:l,params:d}),ye=-1,xe=-1,we=Vt(t,`@compute @workgroup_size(1) fn main() {}`,`timed pass`),Te=`rgba8unorm`,Ee=t.limits.maxTextureDimension2D,De=Math.min(r.pxPerMm??8,Ee/Math.max(i,c)),Oe=Bo(Math.floor(i*De),Ee),ke=Bo(Math.floor(c*De),Ee),Ae=null,Me=null,Ne=!0,Fe=!1,Ie=!1,Le=null,Be=(e,t,n,r)=>{let i=Le;Le={i0:Math.min(i?.i0??e,e),j0:Math.min(i?.j0??t,t),i1:Math.max(i?.i1??n,n),j1:Math.max(i?.j1??r,r)}},He=(e,t,n)=>Be(Math.floor((e-n)/l)-1,Math.floor((t-n)/l)-1,Math.ceil((e+n)/l)+1,Math.ceil((t+n)/l)+1),We=0,Ke=t.createShaderModule({label:`render`,code:Ro}),Ye=t.createShaderModule({label:`render cells`,code:Bi}),$e=t.createComputePipelineAsync({label:`render cells`,layout:`auto`,compute:{module:Ye,entryPoint:`main`}}),tt=Vt(t,`const pigmentCount = ${A}u;\n${zi}`,`paintEdges`,[`sumLayers`,`findEdges`]),nt=[`suspendedPigmentGPerM2`,`depositedPigmentGPerM2`,`paperPigmentGPerM2`,`pitPigmentGPerM2`,Qe,Xe,Ze],rt=d.thicknessMm<=0,it=Ii(t,u,!rt&&nt.every(e=>g.has(e)),Lo,A),at=GPUShaderStage.FRAGMENT,ot=GPUShaderStage.VERTEX,st={type:`read-only-storage`},ct={sampleType:`unfilterable-float`},lt=t.createBindGroupLayout({label:`paper render`,entries:[{binding:0,visibility:at|ot,buffer:{}},{binding:1,visibility:at,buffer:st},{binding:2,visibility:at,texture:ct},{binding:3,visibility:at,buffer:st},{binding:4,visibility:at,buffer:st},{binding:5,visibility:at,buffer:st},{binding:6,visibility:at,buffer:{}},{binding:7,visibility:at,texture:{viewDimension:`2d-array`}},{binding:8,visibility:at,texture:ct},{binding:9,visibility:at,buffer:st},{binding:10,visibility:at,buffer:st},{binding:11,visibility:at,texture:{}},{binding:12,visibility:at,sampler:{}},{binding:13,visibility:ot,buffer:st},{binding:14,visibility:at,buffer:st},{binding:15,visibility:at,texture:ct},{binding:16,visibility:at,texture:ct},{binding:17,visibility:at,texture:ct},{binding:18,visibility:at,texture:{}},{binding:19,visibility:at,texture:{sampleType:`uint`}}]}),ut=t.createPipelineLayout({bindGroupLayouts:[lt]}),dt=(e,n)=>t.createRenderPipelineAsync({label:`paper render${e?`, far`:``}${n?`, edged`:``}`,layout:ut,vertex:{module:Ke,entryPoint:`vs`,constants:{edged:+!!n}},fragment:{module:Ke,entryPoint:`fs`,targets:[{format:Te}],constants:{far:+!!e,heights:e?2:1,edged:+!!n}},primitive:{topology:`triangle-strip`}}),pt=Rt(Ke,`render`,[dt(!0,!1)]),mt=null,ht=null,_t=()=>ht??=Promise.all([dt(!1,!1),dt(!0,!0),dt(!1,!0)]).then(([e,t,n])=>(Ne=!0,mt={far:t,set:{plain:e,edged:n}},mt.set));await Promise.resolve(),ne();let[vt,yt,[bt],[xt],St,[Ct,wt],[Tt,Et],Dt]=await Promise.all([M,R,we,pt,$e,tt,O,it,oe]),Ot=(e,t=S)=>t.createView({baseMipLevel:e,mipLevelCount:1}),kt=Array.from({length:6},(e,n)=>t.createBindGroup({label:`grain mips ${n}`,layout:(n===0?Tt:Et).getBindGroupLayout(0),entries:[{binding:0,resource:n===0?b.createView():Ot(n-1)},{binding:1,resource:Ot(n)},{binding:2,resource:Ot(n,D)},...n===0?[]:[{binding:3,resource:Ot(n-1,D)}]]}));ee=()=>{let e=t.createCommandEncoder({label:`grain mips`}),n=e.beginComputePass({label:`grain mips`});kt.forEach((e,t)=>{n.setPipeline(t===0?Tt:Et),n.setBindGroup(0,e);let r=(512>>t)/8;n.dispatchWorkgroups(Math.ceil(r),Math.ceil(r))}),n.end(),t.queue.submit([e.finish()])},ee();let At=vt;At.setActiveTiles(h);let Mt=t.createBuffer({label:`paint colour`,size:Oi([],[],[]).byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),Nt=null,It=()=>{Nt!==p.pigments&&(Nt=p.pigments,t.queue.writeBuffer(Mt,0,Oi(p.pigments.pigments.map(Ti),p.pigments.pigments.map(e=>Ei(e,p.pigments.driedVeilShare)),p.pigments.pigments.map(e=>Di(e,p.pigments.flocSolidFraction)))))},Lt=new ArrayBuffer(96),zt=new Float32Array(Lt),Bt=new Uint32Array(Lt),Ht=t.createBuffer({label:`paper view`,size:Lt.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),Ut=t.createBuffer({label:`no pigment`,size:16,usage:GPUBufferUsage.STORAGE}),Wt=!1,Kt=t.createTexture({label:`render cells`,size:[u.nx,u.ny],format:`rgba32float`,usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING}),Jt=t.createBuffer({label:`render cells size`,size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),Yt=new ArrayBuffer(32),Xt=new Uint32Array(Yt),Zt=new Float32Array(Yt);Xt.set([u.nx,u.ny]);let Qt=Math.ceil(u.nx/16),$t=Math.ceil(u.ny/16),en=t.createBuffer({label:`tiles drawn`,size:4*Qt*$t*4,usage:GPUBufferUsage.STORAGE}),rn=(e,n=`rgba16float`)=>t.createTexture({label:e,size:[u.nx,u.ny],format:n,usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING}),an=rn(`layer totals`),cn=rn(`paint inside edges`),ln=rn(`paint outside edges`),un=rn(`cell paints`,`r32uint`),dn=t.createBuffer({label:`no cell values`,size:u.nx*u.ny*4,usage:GPUBufferUsage.STORAGE}),fn=t.createSampler({label:`grain`,addressModeU:`repeat`,addressModeV:`repeat`,magFilter:`linear`,minFilter:`linear`,mipmapFilter:`linear`}),pn,mn,hn,gn=zo.findIndex(e=>e.field===`airHumidityRise`)+1,_n=zo.findIndex(e=>e.field===B)+1,vn,yn,bn,xn=()=>{Wt=nt.every(e=>g.has(e));let e=nt.map(e=>Wt?g.buffer(e):Ut),n=e=>g.has(e)?g.buffer(e):dn;pn=t.createBindGroup({label:`render cells`,layout:St.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Jt}},{binding:1,resource:{buffer:ie}},{binding:2,resource:{buffer:n(Ze)}},{binding:4,resource:Kt.createView()},{binding:5,resource:{buffer:re}},{binding:6,resource:b.createView()},{binding:7,resource:{buffer:en}},{binding:8,resource:{buffer:n(C)}}]});let r=[{binding:0,resource:{buffer:Jt}},{binding:1,resource:{buffer:en}}];Wt&&(mn=t.createBindGroup({label:`sum layers`,layout:Ct.getBindGroupLayout(0),entries:[...r,{binding:2,resource:{buffer:e[2]}},{binding:3,resource:{buffer:e[1]}},{binding:4,resource:{buffer:e[3]}},{binding:7,resource:an.createView()},{binding:11,resource:{buffer:e[0]}},{binding:12,resource:{buffer:e[4]}},{binding:13,resource:un.createView()}]})),hn=t.createBindGroup({label:`find edges`,layout:wt.getBindGroupLayout(0),entries:[...r,{binding:8,resource:an.createView()},{binding:9,resource:cn.createView()},{binding:10,resource:ln.createView()}]});let i=[{binding:0,resource:{buffer:Ht}},{binding:2,resource:Kt.createView()},{binding:4,resource:{buffer:e[1]}},{binding:5,resource:{buffer:e[2]}},{binding:6,resource:{buffer:Mt}},{binding:8,resource:b.createView()},{binding:9,resource:{buffer:e[3]}},{binding:10,resource:{buffer:e[4]}},{binding:11,resource:S.createView()},{binding:12,resource:fn},{binding:14,resource:{buffer:e[5]}},{binding:15,resource:cn.createView()},{binding:16,resource:ln.createView()},{binding:17,resource:an.createView()},{binding:18,resource:D.createView()},{binding:19,resource:un.createView()}],a=n=>t.createBindGroup({label:`paper render`,layout:lt,entries:[...i,{binding:1,resource:{buffer:n}},{binding:3,resource:{buffer:e[0]}},{binding:7,resource:Dt.texture.createView({dimension:`2d-array`})},{binding:13,resource:{buffer:en}}]});Wt&&g.has(`dryPaintMm`)&&Dt.bind({surfaceWaterMm:re,depositSetFraction:g.buffer(P),depositedGPerM2:e[1],pitGPerM2:e[3],peakGPerM2:e[4],paperGPerM2:e[2],vehicleGPerM2:g.buffer(B),dryPaintMm:g.buffer(E),touchedShare:e[6],touchReachMm:e[5]},i),Ne=!0,vn=a(re),yn=g.has(`airHumidityRise`)?a(g.buffer(`airHumidityRise`)):vn,bn=a(g.buffer(B))};xn(),Dt.setParams(d,p.pigments);let Sn=()=>Dt.blank(wi(rt));Sn();let Cn=0,wn=0,Tn=!1,En=(n,r,a,o)=>{zt.set([n.widthPx,n.heightPx,n.originXPx,n.originYPx,n.pxPerMm,l,i,c]),Bt[8]=u.nx,Bt[9]=u.ny,zt[10]=pe(de(d)),Bt[11]=Wt?A:0,Bt[12]=r;let s=zo[r-1];zt[13]=s?s.fullAt||pe(le(d)):1,zt[14]=te,zt[15]=+!!rt,zt[16]=a;let f=1/n.pxPerMm,p=Math.min(4,Math.max(1,Math.round(f/l)));Bt[17]=p,zt[18]=Math.max(0,Math.log2(f/p/e)-.5),Bt[19]=+!!o,zt[20]=pe(le(d)),It(),t.queue.writeBuffer(Ht,0,Lt)},Dn=(e,n)=>{Xt[2]=[`live`,`all`,`export`,`written`].indexOf(n),Zt[3]=pe(le(d))/500;let{i0:r,j0:i,i1:a,j1:o}=Le??{i0:0,j0:0,i1:0,j1:0};Xt.set([r,i,a,o].map(e=>Math.max(0,e)),4),t.queue.writeBuffer(Jt,0,Yt);let s=e.beginComputePass({label:`render cells`});s.setPipeline(St),s.setBindGroup(0,pn),s.dispatchWorkgroups(Qt,$t),Wt&&(s.setPipeline(Ct),s.setBindGroup(0,mn),s.dispatchWorkgroups(Qt,$t),s.setPipeline(wt),s.setBindGroup(0,hn),s.dispatchWorkgroups(Qt,$t)),s.end()},On=(e,t,n,r,i,a,o)=>{En(n,Cn,i,r.edged!==null),Dn(e,a);let s=e.beginRenderPass({label:`paper render`,colorAttachments:[{view:t.createView(),loadOp:a===`live`?`load`:`clear`,storeOp:`store`,clearValue:[0,0,0,1]}],...o?{timestampWrites:o}:{}});s.setBindGroup(0,Cn===gn?yn:Cn===_n?bn:vn),s.setViewport(0,0,n.widthPx,n.heightPx,0,1),s.setScissorRect(0,0,n.widthPx,n.heightPx);for(let e of[r.plain,r.edged])e&&(s.setPipeline(e),s.draw(4,Qt*$t));s.end()},An=(n=!1)=>{if(!Wt||rt)return;let r=t.createCommandEncoder({label:`fold dry paint`}),a={originXPx:0,originYPx:0,widthPx:i/e,heightPx:c/e,pxPerMm:1/e};En(a,0,0,!1),Dn(r,`export`),Dt.fold(r,n),t.queue.submit([r.finish()])},jn=e=>{let n=Math.min(e.targetWidthPx,Oe)+4,r=Math.min(e.targetHeightPx,ke)+4;return Me?.width===n&&Me.height===r?Me:(Me?.destroy(),Me=t.createTexture({label:`paper view`,size:[Bo(n,Ee),Bo(r,Ee)],format:Te,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}))};return{widthMm:i,heightMm:c,cellMm:l,pxPerMm:De,pictureWidthPx:Oe,pictureHeightPx:ke,get view(){return Ae},nx:u.nx,ny:u.ny,get params(){return d},get brushParams(){return p.brush},get pigmentParams(){return p.pigments},get stack(){return m},async setStack(e){zr(e,kn);let n=++wn;v(e),await ae();let r=await Kr(t,g,e,kn,jr,u,d,p);n!==wn||Tn?r.destroy():(r.setParams(d,p),r.setActiveTiles(h),At.destroy(),At=r,m=e,xn())},setActiveTiles(e){h=e,At.setActiveTiles(e)},get activeTiles(){let e=At.activeTiles;return e&&e.active!==null?{active:e.active,of:e.of}:null},get lastPlan(){return me},get maxDepthMm(){return I?.maxDepthMm??0},get lastDepthReading(){return I},get surfaceStats(){return z},get grainPlateauMm(){return te},touch(e){let t=nn(u.nx,u.ny,l,e);t&&K.push(t)},foldDryPaint(){_e||An()},swirl(e){q=e},lift(e){se=e},changeBrushLoad(e,t,n=!1){let r=X.at(-1);n&&r&&r.kind===t?X[X.length-1]={change:e,kind:t}:X.push({change:e,kind:t})},dipBrush(e){X.push({change:Re(e),kind:void 0})},get changesWaiting(){return X.length>0},get appliedChange(){return ue},get brushLoadStep(){return G?.latestStep??-1},get steps(){return Z},get writtenStep(){return Q},get dry(){let e=I;return!e||e.stepIndex<ge?_e:e.maxDepthMm<=d.dryDepthMm&&e.maxPaperWaterMm<=d.dryDepthMm&&e.maxUnsetShare===0},pollReadings(){yt.poll()},get longestDryingStepS(){return ve(Vo).dtS},dryFor(e){let n=ve(e);if(n.stages.length===0||!(n.dtS>0))return n;let r=t.createCommandEncoder({label:`paper dries`}),i=r.beginComputePass({label:`paper dries`});return At.record(()=>i,n,{patches:[]}),i.end(),yt.record(r,Z),t.queue.submit([r.finish()]),yt.poll(),Z+=1,Ie=!0,n},get brushLoadValues(){return G?.latest??new Float32Array(1)},writeBrushLoad(e,n){if(!G)throw Error(`this stack has no brush load`);t.queue.writeBuffer(g.buffer(je),0,e),fe=n,ye=Z},get brushDepletes(){return J},set brushDepletes(e){J=e},get brushWrittenStep(){return ye},get patchesWaiting(){return K.length>0||q!==null||se!==null},get lastTouchStep(){return xe},get brushLoad(){return ze(G?.latest??new Float32Array(1),fe)},step(e,t,n){yt.poll(),W.poll(),G?.poll(),At.poll();let r=X.shift();ue=r?{kind:r.kind,step:Z}:null,r&&(fe=r.change.capacityMl,G?.change(e,r.change));let a=K.slice(0,16);K=K.slice(16);let o=q;q=null,o&&(He(o.xMm,o.yMm,o.radiusMm),Ie=!0,xe=Z);let s=se;se=null,s&&(He(Math.min(i,Math.max(0,s.centreMm.x)),Math.min(c,Math.max(0,s.centreMm.y)),Math.max(l,s.radiusMm)),Ie=!0,xe=Z),(a.length>0||o||s)&&(ge=Z,_e=!1),(t>0||a.length>0||r)&&(Ie=!0);for(let{i0:e,j0:t,ni:n,nj:r}of a)Be(e-1,t-1,e+n+1,t+r+1);a.length>0&&(fe=a.at(-1).capacityMl,xe=Z);let u=G?.latest[0]??0,f=G?Ve(qe(G.latest,Ue(p.pigments.pigments),Ge(p.pigments.pigments)),p.brush):1,h=a.reduce((e,n)=>e+et(n,t,a.length),0),g=a.reduce((e,n)=>Math.max(e,Math.min(jt(n.contactRadiusMm,1,n.speedMmPerS,n.headMm,d,p.brush,f,n.meanPressurePa),(I?.maxDepthMm??0)+Ft(1,n.headMm,d,p.brush,f)*30*Math.max(t,h)+Pt(n.contactRadiusMm,n.meanPressurePa,1,n.speedMmPerS,n.headMm,d,p.brush,f))+Math.max(0,u-n.capacityMl*he)/(Math.PI*n.contactRadiusMm**2)),a.length>0?ft(p.brush):0);if(N.addTopUp(Z,G?Se(g,g*Je(G.latest),d):0),o&&G){let e=o.exchangedFraction*G.latest[0],t=(I?.maxDepthMm??0)+e/(Math.PI*o.radiusMm**2);N.addTopUp(Z,Se(t,t*Je(G.latest),d))}if(s&&G){let e=G.latest,t=Pe(A),n=e[t]??0;if(n>0){let r=(I?.maxDepthMm??0)+n/(Math.PI*Math.max(l,s.radiusMm)**2);N.addTopUp(Z,Se(r,r*(e[t+1]??0)/n,d))}}let _=sn(t,m.stages,kn,{maxVehiclePullBoundMm4PerS2:N.boundMm(),cellMm:l,params:d});me=_;let v=null;At.record(t=>{if(v&&!n)return v;v?.end();let r=n?.(t);return v=e.beginComputePass({label:n?`paper step: ${_.stages[t].name}`:`paper step`,...r?{timestampWrites:r}:{}}),r&&(v.setPipeline(bt),v.dispatchWorkgroups(1)),v},_,{patches:a,swirl:o,beadDrop:s,depletes:J}),v?.end(),yt.record(e,Z),W.record(e,Z),At.recordReadbacks(e,Z),G?.record(e,Z),Z+=1},setParams(e){let t=d;d={...d,...e},Ne=!0,At.setParams(d,p),yt.setParams(d),Dt.setParams(d,p.pigments),(d.grainRmsMm!==t.grainRmsMm||d.grainSpacingMm!==t.grainSpacingMm||d.grainSkew!==t.grainSkew)&&(ne(),At.resetTiles())},setBrushParams(e){p={...p,brush:{...p.brush,...e}},At.setParams(d,p)},setPigmentParams(e){p={...p,pigments:f({...p.pigments,...e})},At.setParams(d,p),Dt.setParams(d,p.pigments)},readFields:()=>g.readFields(),async readSnapshot(){let e=Dt.painted?Dt.read():void 0,t=Pr(u,await g.readFields(),y());return e?{...t,dryColour:await e}:t},writeFields(e){let{write:n,ignored:r}=Fr(e,u,y(),[a,o]),i=new Map(n.map(e=>[e.name,e.values])),s=i.get(Xe);s&&!i.has(`touchedShare`)&&i.set(Ze,gt(s,{heightMm:k,plateauMm:te},u));let c=i.get(`surfaceWaterMm`);c&&!i.has(`wettedShare`)&&g.has(`wettedShare`)&&i.set(C,be(c,d.dryDepthMm));let l=(e.coats??[]).map(t=>new Map(Fr({...e,fields:t},u,y()).write.map(e=>[e.name,e.values])));if(rt)for(let[e,t]of l.splice(0).flatMap(e=>[...e]))e.endsWith(`GPerM2`)&&i.set(e,t.map((t,n)=>t+(i.get(e)?.[n]??0)));let f=e=>{let n=t.createCommandEncoder({label:`writeFields`});for(let{spec:t,buffer:r}of g.fields())e.has(t.name)||n.clearBuffer(r);t.queue.submit([n.finish()])},p=e=>{for(let[n,r]of e)t.queue.writeBuffer(g.buffer(n),0,r)};e.dryColour?Dt.write(e.dryColour):Sn(),f(new Set);for(let e of l)p(e),An(!0);f(new Set([...i.keys(),...l.length>0?[E]:[]])),p(i),At.resetTiles(),K=[],q=null,se=null,ce(),Q=Z,ge=Z,_e=!1,Ne=!0,Fe=!0;let m=new Float32Array(u.nx*u.ny),h=i.get(`surfaceWaterMm`)??m;return N.addTopUp(Z,Ce(h,i.get(`vehicleGPerM2`)??m,i.get(`depositSetFraction`)??m,i.get(`surfaceCoverage`)??m,d)),{ignored:r}},clear(){let e=t.createCommandEncoder({label:`clear`});for(let t of g.fields())e.clearBuffer(t.buffer);t.queue.submit([e.finish()]),Sn(),At.resetTiles(),K=[],q=null,se=null,ce(),ge=Z,_e=!0,Ne=!0},setLook(e){let t=+(e===`sheen`);t!==We&&(Ne=!0),We=t},setView(e){let t=zo.findIndex(t=>t.field===e),n=t>=0&&g.has(e)?t+1:0;n!==Cn&&(Ne=!0),Cn=n},render(e,t,n){let r=Ki(t,De,Oe,ke);if(!r)return Ae=null,!1;let i=jn(t),a=JSON.stringify(r),o=Ae?.texture!==i||Ae.key!==a;if(!Ne&&!o&&!Ie)return!1;let s=Ne||o||Cn>0,c=Fe;Fe=!1,Ne=!1,Ie=!1,_t();let l=t.pxPerMm>=De;return On(e,i,r,l&&mt?.set||{plain:xt,edged:mt?.far??null},We,c?`written`:s?`all`:`live`,n?.()),Le=null,Ae={texture:i,region:r,key:a},!0},async drawPicture(e){let{xPx:n,yPx:r,widthPx:i,heightPx:a}=e??{xPx:0,yPx:0,widthPx:Oe,heightPx:ke},o=await _t(),s=t.createTexture({label:`picture`,size:[i,a],format:Te,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}),c=t.createCommandEncoder({label:`picture`}),l={originXPx:-n,originYPx:-r,widthPx:i,heightPx:a,pxPerMm:De};return On(c,s,l,o,0,`export`),t.queue.submit([c.finish()]),s},destroy(){Tn=!0,Me?.destroy(),Dt.destroy(),S.destroy(),D.destroy(),Ht.destroy(),b.destroy(),Mt.destroy(),Ut.destroy(),Kt.destroy(),Jt.destroy(),en.destroy(),an.destroy(),cn.destroy(),ln.destroy(),un.destroy(),dn.destroy(),At.destroy(),yt.destroy(),W.destroy(),G?.destroy(),g.destroy()}}}var Uo=`// Shows a sheet's view (render.wgsl drew it for this placement) in the
// client's texture, on the desk: pixel for pixel, or magnified between the
// set resolution's pixels when zoomed in past it (decision 29). A display,
// not physics. The view's values are sRGB-encoded already and pass through.

struct Show {
  originPx: vec2f,      // the sheet's top-left corner, in target pixels
  shiftPx: vec2f,       // target pixel x lies at x * scale + shiftPx in the view
  viewSizePx: vec2f,    // the part of the view's texture that was drawn
  paperSizeMm: vec2f,
  pxPerMm: f32,         // target pixels per mm: the client's zoom
  scale: f32,
  over: f32,            // 1: drawn over another sheet, the desk left as it is
};

@group(0) @binding(0) var<uniform> show: Show;
@group(0) @binding(1) var view: texture_2d<f32>;
@group(0) @binding(2) var smoothly: sampler;

const deskColour = vec3f(0.23, 0.22, 0.21); // guess: display, render.wgsl's dark board

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let mm = (pixel.xy - show.originPx) / show.pxPerMm;
  // viewSizePx 0: nothing of the sheet in view.
  if (any(mm < vec2f(0.0)) || any(mm >= show.paperSizeMm) || show.viewSizePx.x <= 0.0) {
    if (show.over > 0.5) { discard; }
    return vec4f(deskColour, 1.0);
  }
  let at = clamp(pixel.xy * show.scale + show.shiftPx, vec2f(0.5), show.viewSizePx - 0.5);
  let uv = at / vec2f(textureDimensions(view));
  return vec4f(textureSampleLevel(view, smoothly, uv, 0.0).rgb, 1.0);
}
`;async function Wo(e,t){let n=await It(e,Uo,`picture`),r=await e.createRenderPipelineAsync({label:`picture`,layout:`auto`,vertex:{module:n,entryPoint:`vs`},fragment:{module:n,entryPoint:`fs`,targets:[{format:t}]},primitive:{topology:`triangle-list`}}),i=e.createSampler({magFilter:`linear`,minFilter:`linear`}),a=e.createTexture({label:`no view`,size:[1,1],format:`rgba8unorm`,usage:GPUTextureUsage.TEXTURE_BINDING}),o=()=>{let t=new Float32Array(12),n=e.createBuffer({label:`picture placement`,size:t.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),o=null;return{record:(s,c,l,u,d,f)=>{let p=l.view?.texture??a,m=l.view?.region;o?.texture!==p&&(o={texture:p,group:e.createBindGroup({label:`picture`,layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n}},{binding:1,resource:p.createView()},{binding:2,resource:i}]})}),t.set([u.originXPx,u.originYPx,m?.shiftXPx??0,m?.shiftYPx??0,m?.widthPx??0,m?.heightPx??0,l.widthMm,l.heightMm,u.pxPerMm,m?.scale??1,+!!d]),e.queue.writeBuffer(n,0,t);let h=s.beginRenderPass({label:d?`picture over`:`picture`,colorAttachments:[{view:c,loadOp:d?`load`:`clear`,storeOp:`store`,clearValue:[0,0,0,1]}],...f?{timestampWrites:f}:{}});h.setPipeline(r),h.setBindGroup(0,o.group),h.draw(3),h.end()},destroy:()=>n.destroy()}},s=o(),c=o();return{draw:(e,t,n,r,i)=>s.record(e,t,n,r,!1,i),drawOver:(e,t,n,r,i)=>c.record(e,t,n,r,!0,i),destroy(){s.destroy(),c.destroy(),a.destroy()}}}function Go(e){let t=null,n=null,r=!1,i=r=>{t=requestAnimationFrame(i);let a=n===null?null:r-n;n=r,e(r,a)},a=()=>{r||t!==null||document.visibilityState===`hidden`||(n=null,t=requestAnimationFrame(i))},o=()=>{t!==null&&cancelAnimationFrame(t),t=null},s=()=>{document.visibilityState===`hidden`?o():a()};return document.addEventListener(`visibilitychange`,s),a(),{stop(){r=!0,o(),document.removeEventListener(`visibilitychange`,s)}}}function Ko(e){let t=qo(e),n=!1,r=new ResizeObserver(r=>{for(let i of r){let r=i.devicePixelContentBoxSize?.[0];r?(n=!0,t={width:r.inlineSize,height:r.blockSize}):t=qo(e)}});try{r.observe(e,{box:`device-pixel-content-box`})}catch{r.observe(e,{box:`content-box`})}let i=null,a=()=>{n||(t=qo(e)),o()},o=()=>{i?.removeEventListener(`change`,a),i=matchMedia(`(resolution: ${devicePixelRatio}dppx)`),i.addEventListener(`change`,a)};return o(),{applySize(n,r=!1){let i=r?1/Math.max(1,devicePixelRatio):1,a=Jo(t.width*i,1,n),o=Jo(t.height*i,1,n);return e.width===a&&e.height===o?!1:(e.width=a,e.height=o,!0)},stop(){r.disconnect(),i?.removeEventListener(`change`,a)}}}function qo(e){let t=e.getBoundingClientRect();return{width:Math.round(t.width*devicePixelRatio),height:Math.round(t.height*devicePixelRatio)}}function Jo(e,t,n){return Math.min(n,Math.max(t,Math.round(e)))}async function Yo(e){if(!(`gpu`in navigator))return{ok:!1,failure:{reason:`no-webgpu`,detail:window.isSecureContext?`navigator.gpu is undefined`:`navigator.gpu is undefined: the page is not a secure context (https or localhost)`}};let t;try{t=await navigator.gpu.requestAdapter({powerPreference:`high-performance`})}catch(e){return{ok:!1,failure:{reason:`no-adapter`,detail:String(e)}}}if(!t)return{ok:!1,failure:{reason:`no-adapter`,detail:`requestAdapter() returned null`}};let n;try{n=await t.requestDevice({label:`watercolor`,requiredFeatures:t.features.has(`timestamp-query`)?[`timestamp-query`]:[],requiredLimits:{maxStorageBufferBindingSize:Math.min(t.limits.maxStorageBufferBindingSize,1024*2**20),maxBufferSize:Math.min(t.limits.maxBufferSize,1024*2**20)}})}catch(e){return{ok:!1,failure:{reason:`no-device`,detail:String(e)}}}let r=e.getContext(`webgpu`);if(!r)return n.destroy(),{ok:!1,failure:{reason:`no-device`,detail:`canvas.getContext("webgpu") returned null`}};let i=navigator.gpu.getPreferredCanvasFormat();r.configure({device:n,format:i,alphaMode:`opaque`});let a=t.info??{};return{ok:!0,gpu:{device:n,context:r,format:i,adapter:{vendor:a.vendor??``,architecture:a.architecture??``,description:a.description??``,isFallback:a.isFallbackAdapter??!1}}}}export{Ie as $,Zr as A,Jt as B,wi as C,ti as D,Ei as E,kn as F,qe as G,jt as H,un as I,Ue as J,Ye as K,cn as L,br as M,Fn as N,$r as O,In as P,Le as Q,en as R,Gi as S,Ci as T,xt as U,It as V,He as W,Pe as X,Ve as Y,Me as Z,_a as _,Ho as a,oe as at,Ui as b,Io as c,j as ct,Co as d,s as dt,Ne as et,co as f,xa as g,Da as h,Wo as i,he as it,xr as j,ii as k,Ao as l,ne as lt,Ca as m,Ko as n,Y as nt,zo as o,q as ot,Ia as p,Ge as q,Go as r,me as rt,Po as s,ae as st,Yo as t,Fe as tt,Fo as u,A as ut,ba as v,Ti as w,Wi as x,va as y,tn as z};