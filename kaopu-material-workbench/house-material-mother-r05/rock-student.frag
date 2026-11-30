#version 300 es
precision highp float;
precision highp int;

uniform vec2 uResolution;
uniform vec3 uEye, uTarget;
uniform float uLens;
uniform int uCase;
uniform float uSeed;
uniform vec4 uShape;
uniform vec3 uScale;
uniform vec4 uLayerStrength, uLayerFrequency, uLayerCover, uLayerSeed;
uniform vec4 uMaterial;
uniform float uFilter;
uniform int uSamples, uView;
uniform vec3 uBaseColor;
out vec4 outColor;

// Student functions. All spatial fields are evaluated in a local, unitless
// object frame. Camera and display filtering do not alter the shape field.
float sat(float x) { return clamp(x, 0., 1.); }
float latticeHash(vec3 id) {
    vec3 p = fract(id * vec3(.1031, .1117, .0973));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
}
vec3 cellOffset(vec3 id) {
    return vec3(latticeHash(id), latticeHash(id + vec3(19., 3., 7.)),
                latticeHash(id + vec3(5., 17., 29.))) - .5;
}
vec4 scalarField(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 e = f*f*(3.-2.*f), de = 6.*f*(1.-f);
    float a = latticeHash(i), b = latticeHash(i + vec3(1,0,0));
    float c = latticeHash(i + vec3(0,1,0)), d = latticeHash(i + vec3(1,1,0));
    float g = latticeHash(i + vec3(0,0,1)), h = latticeHash(i + vec3(1,0,1));
    float j = latticeHash(i + vec3(0,1,1)), k = latticeHash(i + vec3(1,1,1));
    float v0 = mix(mix(a,b,e.x),mix(c,d,e.x),e.y);
    float v1 = mix(mix(g,h,e.x),mix(j,k,e.x),e.y);
    vec3 gradient = vec3(
        mix(mix(b-a,d-c,e.y),mix(h-g,k-j,e.y),e.z)*de.x,
        mix(mix(c-a,d-b,e.x),mix(j-g,k-h,e.x),e.z)*de.y,
        (v1-v0)*de.z
    );
    return vec4(mix(v0,v1,e.z), gradient);
}
float fieldValue(vec3 p) { return scalarField(p).x; }
vec3 seedPosition(float seed) { return vec3(.109, .173, -.083)*seed; }

float blendCut(float a, float b, float k) {
    float h = max(k-abs(a-b),0.)/k;
    return max(a,b)+.25*k*h*h;
}
float plane(vec3 p, vec3 n, float offset) {
    return dot(p, n)*inversesqrt(dot(n,n)) - offset;
}
float edgePlane(vec2 p, vec2 a, vec2 b) {
    vec2 step = b-a;
    return dot(p-a, vec2(-step.y,step.x))*inversesqrt(dot(step,step));
}
float wetStoneShape(vec3 p, float roundness, float chipped, float taper) {
    // The broad shoulders, offset crest and right-hand point are the authored
    // planes of this specimen. Depth faces carry material through the turn.
    vec2 crest = vec2(-.11,.91);
    vec2 ridge = vec2(.12,.95);
    vec2 shoulder = vec2(.40,.735);
    vec2 horn = vec2(mix(.75,1.11,taper), .20);
    vec2 heel = vec2(.21,mix(-.78,-1.025,taper));
    float d = edgePlane(p.xy,vec2(-.31,.78),crest);
    d = blendCut(d,edgePlane(p.xy,crest,ridge),roundness);
    d = blendCut(d,edgePlane(p.xy,ridge,shoulder),roundness);
    d = blendCut(d,edgePlane(p.xy,shoulder,horn),roundness);
    d = blendCut(d,edgePlane(p.xy,horn,heel),roundness);
    d = blendCut(d,edgePlane(p.xy,heel,vec2(-.47,-.63)),roundness);
    d = blendCut(d,edgePlane(p.xy,vec2(-.47,-.63),vec2(-.88,.045)),roundness);
    d = blendCut(d,edgePlane(p.xy,vec2(-.88,.045),vec2(-.31,.78)),roundness);
    d = blendCut(d,plane(p,vec3(-.55,-.27,1.),.58-.10*chipped),roundness);
    d = blendCut(d,plane(p,vec3(.39,.3,1.),.59-.07*chipped),roundness);
    d = blendCut(d,plane(p,vec3(.14,-.85,1.),.62),roundness);
    d = blendCut(d,plane(p,vec3(-.25,.76,1.),.65),roundness);
    d = blendCut(d,plane(p,vec3(-.20,.25,-1.),.56),roundness);
    return blendCut(d,plane(p,vec3(.62,-.38,-1.),.63-.08*chipped),roundness);
}
float cutStoneShape(vec3 p, float roundness, float chipped, float taper) {
    float d = length(p*vec3(.88,1.06,.95)) - .97;
    d = blendCut(d,plane(p,vec3(.58,.81,.29),.73),roundness);
    d = blendCut(d,plane(p,vec3(-.88,.32,.43),.78-.16*chipped),roundness);
    d = blendCut(d,plane(p,vec3(-.21,-.89,.45),.75-.22*taper),roundness);
    d = blendCut(d,plane(p,vec3(.73,-.38,.38),.78-.12*chipped),roundness);
    d = blendCut(d,plane(p,vec3(-.42,.65,-.48),.81-.13*chipped),roundness);
    d = blendCut(d,plane(p,vec3(.26,.1,1.),.80-.13*chipped),roundness);
    return blendCut(d,plane(p,vec3(.38,-.42,-1.),.79),roundness);
}
float boxDistance(vec3 p, vec3 halfSpan) {
    vec3 q = abs(p)-halfSpan;
    return length(max(q,0.)) + min(max(q.x,max(q.y,q.z)),0.);
}
float poreDistance(vec3 q,float frequency,float size) {
    vec3 cell = floor(q*frequency+.5);
    vec3 p = q*frequency-cell-.20*cellOffset(cell);
    float radius = size * mix(.48,1.,latticeHash(cell+vec3(4.,31.,2.)));
    return (length(p)-radius)/frequency;
}
float volcanicShape(vec3 p, float roundness, float chipped, vec3 phase) {
    vec3 q = p+vec3(.1*p.y,0.,-.12*p.x);
    float body = boxDistance(q,vec3(.73,.83,.5))-.04-.35*roundness;
    body = blendCut(body,plane(p,vec3(-.66,.67,-.3),.86-.18*chipped),roundness);
    body = blendCut(body,plane(p,vec3(.76,-.66,.2),.99-.16*chipped),roundness);
    if (body > .14) return body;
    float largePores = poreDistance(p+phase*.13,3.35,.38);
    float finePores = poreDistance(p+.21+phase*.23,8.75,.35);
    return blendCut(body,-min(largePores,finePores),.012+roundness*.13);
}
float piece(vec3 p,vec3 center,vec3 span,float chamfer) {
    vec3 q = p-center;
    float d = boxDistance(q,span);
    d = max(d,plane(q,vec3(.8,-.9,-.22),.6*length(span)));
    return max(d,plane(q,vec3(-.5,.7,.62),.43*length(span)))-chamfer;
}
float fragmentedShape(vec3 p,float roundness,float chipped,float taper,vec3 phase) {
    vec3 drift = vec3((phase.x-1.2)*.015,0.,phase.z*.013);
    float bevel = roundness*.35;
    float d = piece(p,vec3(.08,-.18,.03),vec3(.33,.43,.27),bevel);
    d = min(d,piece(p,vec3(-.5,.19,.02),vec3(.48,.12,.28),bevel));
    d = min(d,piece(p,vec3(.48,.38,-.04)+drift,vec3(.21,.17,.23),bevel));
    d = min(d,piece(p,vec3(.51,-.52,-.01)-drift,vec3(.19,.16,.24),bevel));
    d = min(d,piece(p,vec3(-.20,-.58,.16),vec3(.16,.19,.13),bevel));
    d = min(d,piece(p,vec3(-.37,.51,-.20)+drift,vec3(.14,.08,.14),bevel));
    d = min(d,piece(p,vec3(.19,.69-.18*taper,.2),vec3(.095,.15,.12),bevel));
    d = min(d,piece(p,vec3(.58,.05,.4),vec3(.095,.065,.075),bevel));
    d = min(d,piece(p,vec3(-.09,.75,-.1)-drift,vec3(.087,.11,.07),bevel));
    d = min(d,piece(p,vec3(-.66,-.47,-.18),vec3(.09,.07,.09),bevel));
    return max(d,plane(p,vec3(-.34,.94,-.23),.79-.13*chipped));
}

float localShapeYaw() {
    float randomized = (fract(uSeed*.141421+0.62)-.175)*.65;
    return randomized + (uCase == 1 ? -1.155 : 0.);
}
vec3 localShapePoint(vec3 world) {
    vec3 p = world/uScale;
    float yaw = localShapeYaw(), c = cos(yaw), s = sin(yaw);
    p.xz = mat2(c,s,-s,c)*p.xz;
    p.x += .13*uShape.z*p.y*p.y;
    return p;
}
float objectDistance(vec3 world) {
    vec3 p = localShapePoint(world);
    vec3 phase = seedPosition(uSeed);
    float roundness = .019 + .113*uShape.x;
    float d;
    if (uCase == 1) d = wetStoneShape(p,roundness,uShape.y,uShape.z);
    else if (uCase == 3) d = volcanicShape(p,roundness,uShape.y,phase);
    else if (uCase == 4) d = fragmentedShape(p,roundness,uShape.y,uShape.z,phase);
    else d = cutStoneShape(p,roundness,uShape.y,uShape.z);
    if (abs(d)<.17) {
        float large = fieldValue(p*vec3(4.5,5.8,5.1)+phase)-.5;
        float small = fieldValue(p*15.3+phase*1.91)-.5;
        d += large*(.015+.075*uShape.w) + small*(.009+.026*uShape.w);
    }
    return d*min(uScale.x,min(uScale.y,uScale.z));
}
vec2 boundsHit(vec3 eye,vec3 ray) {
    float b=dot(eye,ray);
    float radius=1.57*max(uScale.x,max(uScale.y,uScale.z));
    float h=b*b-dot(eye,eye)+radius*radius;
    if (h < 0.) return vec2(1.,0.);
    h=sqrt(h);
    return vec2(max(0.,-b-h),-b+h);
}
float hitStone(vec3 eye,vec3 ray,vec2 range) {
    float t=range.x;
    for (int i=0;i<74;i++) {
        if (t>range.y) break;
        float d=objectDistance(eye+t*ray);
        if (d < .00155) return t;
        t += max(d*.70,.0012);
    }
    return -1.;
}
vec3 shapeNormal(vec3 p,float step) {
    vec2 v=vec2(1.,-1.);
    return normalize(
        v.xyy*objectDistance(p+step*v.xyy)+v.yyx*objectDistance(p+step*v.yyx)+
        v.yxy*objectDistance(p+step*v.yxy)+v.xxx*objectDistance(p+step*v.xxx)
    );
}
float frequencyVisibility(float cycles,float footprint) {
    return 1.-uFilter*smoothstep(.20,.62,cycles*footprint);
}
float materialWave(vec3 p,float frequency,float offset,float footprint) {
    float v=fieldValue(p*frequency+seedPosition(offset));
    return mix(.5,v,frequencyVisibility(frequency,footprint));
}
float exposedLayer(float field,float cover) {
    float edge=1.-cover;
    return smoothstep(edge-.10,edge+.10,field);
}
vec2 crystalDistances(vec3 p) {
    vec3 cell=floor(p), local=fract(p)-.5;
    vec2 nearest=vec2(5.);
    for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) {
        vec3 neighbor=vec3(float(x),float(y),float(z));
        vec3 offset=neighbor+.84*cellOffset(cell+neighbor)-local;
        float d=dot(offset,offset);
        if (d<nearest.x) nearest=vec2(d,nearest.x);
        else nearest.y=min(nearest.y,d);
    }
    return sqrt(nearest);
}

struct Surface {
    vec3 color;
    vec3 normal;
    float rough;
    float water;
    float grain;
    float mask;
};
Surface evaluateMaterial(vec3 p,vec3 n,float footprint) {
    vec3 q=localShapePoint(p);
    vec3 phase=seedPosition(uSeed);
    float f0=max(1.,uLayerFrequency.x), f1=max(1.,uLayerFrequency.y);
    float f2=max(1.,uLayerFrequency.z), f3=max(1.,uLayerFrequency.w);
    float broad=materialWave(q,f0,uSeed+uLayerSeed.x,footprint);
    float mottling=materialWave(q,f1,uSeed+uLayerSeed.y,footprint);
    float grains=materialWave(q,f2,uSeed+uLayerSeed.z,footprint);
    float pores=materialWave(q,f3,uSeed+uLayerSeed.w,footprint);
    vec4 layer = uLayerStrength*vec4(
        exposedLayer(broad,uLayerCover.x), exposedLayer(mottling,uLayerCover.y),
        exposedLayer(grains,uLayerCover.z), exposedLayer(pores,uLayerCover.w)
    );
    vec3 color=pow(max(uBaseColor,vec3(.02)),vec3(2.2));
    float contrast = .73+ .44*broad;
    color*=contrast*(1.-.33*layer.y);
    color=mix(color,color*vec3(1.52,1.47,1.39)+.027,layer.x*.62);
    color=mix(color,vec3(.034,.033,.030),layer.w*.53);
    float rough = uMaterial.y;
    float studyMask=layer.x;
    if (uCase == 1) {
        float mineral = materialWave(q,21.,uSeed+31.,footprint);
        float sediment = materialWave(q,47.,uSeed+53.,footprint);
        float exposed = smoothstep(.36,.70,.50*mineral+.34*broad+.16*sediment);
        color=mix(color*.90,color*vec3(1.31,1.28,1.19)+.025,exposed);
        vec3 streakCoordinate=q*vec3(4.5,31.,7.)+phase;
        streakCoordinate.y+=21.5*q.x+5.1*q.z+2.65*broad;
        float bands=smoothstep(.47,.72,fieldValue(streakCoordinate));
        float yaw=localShapeYaw();
        float lateral=cos(yaw)*n.x-sin(yaw)*n.z;
        float lowerFace=1.-smoothstep(-.49,-.14,n.y+.39*lateral);
        color=mix(color,color*vec3(.49,.63,.77)+vec3(.01,.017,.027),lowerFace*.80);
        color+=lowerFace*bands*vec3(.044,.056,.071)*frequencyVisibility(31.,footprint);
        color+=vec3(.070,.057,.043)*smoothstep(.56,.84,.55*mineral+.45*sediment);
        rough += .09*(pores-.5)-.12*exposed;
        studyMask=exposed;
    } else if (uCase == 3) {
        color=mix(color,color*.38,smoothstep(.45,.80,pores)*(.25+.7*layer.w));
        rough+=.14;
    } else if (uCase == 4) {
        color=mix(color,color*vec3(.76,.86,1.01),smoothstep(.35,.65,mottling));
        rough+=.14;
    } else if (uCase == 5) {
        studyMask = smoothstep(.31,.73,broad*.76+mottling*.24);
        color=mix(color,mix(vec3(.09,.095,.10),vec3(.65,.58,.47),studyMask),layer.x*.90);
    } else if (uCase == 6) {
        studyMask=exposedLayer(broad+.23*(grains-.5),uLayerCover.y);
        color=mix(color,mix(color*.53,vec3(.30,.20,.13),studyMask),uLayerStrength.y*.75);
    } else if (uCase == 7) {
        vec2 metric=crystalDistances(q*(f1*.60)+phase);
        studyMask=1.-smoothstep(.05,.18,metric.y-metric.x);
        color=mix(color,mix(vec3(.035,.07,.09),vec3(.46,.48,.40),sat(metric.x)),
                  uLayerStrength.y*.60);
        color+=studyMask*layer.z*vec3(.21,.25,.23);
        rough-=.09*studyMask;
    } else if (uCase == 8) {
        float v=(dot(q,normalize(vec3(.18,1.,-.23)))+.24*(broad-.5))*f1;
        studyMask=smoothstep(.31,.73,.5+.5*sin(6.2831853*v));
        color=mix(color,mix(vec3(.11,.054,.028),vec3(.65,.45,.28),studyMask),
                  uLayerStrength.x*.88*frequencyVisibility(f1,footprint));
    } else if (uCase == 9) {
        float v=abs(sin((dot(q,vec3(.71,.28,.47))+.031*broad)*f2*4.));
        studyMask=(1.-smoothstep(.08,.29,v))*smoothstep(.35,.60,mottling);
        float influence=uLayerStrength.z*frequencyVisibility(f2,footprint);
        color=mix(color,mix(vec3(.11,.12,.13),vec3(.47,.49,.51),studyMask),influence*.76);
        rough-=influence*studyMask*.28;
    } else if (uCase == 10) {
        studyMask=smoothstep(.14,.85,.51+.61*q.y+.29*(broad-.5));
        color=mix(color,mix(vec3(.13,.069,.047),vec3(.57,.48,.36),studyMask),
                  .76*uLayerStrength.x);
    }
    float frequency=mix(23.,60.,sat(uMaterial.w))*(.79+.006*f2);
    float bandwidth=frequencyVisibility(frequency,footprint);
    vec4 fine=scalarField(q*frequency+phase*3.1);
    vec4 middle=scalarField(q*(frequency*.37)+phase*1.7);
    vec3 derivative=.54*fine.yzw*bandwidth +
                     .46*middle.yzw*frequencyVisibility(frequency*.37,footprint);
    float yaw=localShapeYaw(), c=cos(yaw), s=sin(yaw);
    derivative.y+=.26*uShape.z*q.y*derivative.x;
    derivative.xz=mat2(c,-s,s,c)*derivative.xz;
    derivative/=uScale;
    vec3 slope=derivative-dot(derivative,n)*n;
    float surfaceRelief=(.050+.23*uMaterial.w)*(.55+.45*uLayerStrength.z);
    float water=uMaterial.x*mix(.44,1.,smoothstep(.29,.75,mottling));
    if (uCase == 1) water=uMaterial.x*mix(.56,1.,smoothstep(.26,.67,mottling+.16*n.y));
    color*=1.-water*.15;
    rough=clamp(rough-.23*water+.13*(pores-.5)-.16*layer.z,.095,.96);
    float glitter=smoothstep(.57,.77,.70*fine.x+.30*middle.x)*
                  max(bandwidth,.46*frequencyVisibility(frequency*.37,footprint))*
                  (.55+.45*layer.z);
    return Surface(color,normalize(n-surfaceRelief*slope),rough,water,glitter,
                   sat(max(studyMask*max(uLayerStrength.x,.4),max(layer.y,max(layer.z,layer.w)))));
}

float microfacet(float nl,float nv,float nh,float vh,float rough,float f0) {
    float alpha=rough*rough;
    float a2=alpha*alpha;
    float d=nh*nh*(a2-1.)+1.;
    float distribution=a2/(3.14159265*d*d+.00004);
    float g1=nl/(nl*(1.-alpha)+alpha);
    float g2=nv/(nv*(1.-alpha)+alpha);
    float fresnel=f0+(1.-f0)*pow(1.-vh,5.);
    return distribution*g1*g2*fresnel/(4.*nl*nv+.001);
}
vec3 sourceLight(Surface m,vec3 v,vec3 l,vec3 energy) {
    float nl=max(.001,dot(m.normal,l)), nv=max(.01,dot(m.normal,v));
    vec3 h=normalize(v+l);
    float nh=sat(dot(m.normal,h)), vh=sat(dot(v,h));
    float body=microfacet(nl,nv,nh,vh,m.rough,.045);
    float film=microfacet(nl,nv,nh,vh,.24+.19*m.rough,.040);
    // A narrow wet lobe and a sparse granular modulation remain distinct
    // from the broad diffuse response of the stone base.
    return energy*nl*(m.color*.66 + min(body,2.3)*.70 +
                     m.water*min(film,2.8)*(.59+1.22*m.grain));
}
vec3 studioStone(Surface m,vec3 p,vec3 n,vec3 ray) {
    float inside=objectDistance(p+.085*n);
    float ambientOcclusion=mix(.53,1.,sat(inside/.073));
    vec3 key=normalize(vec3(.22,.83,.52));
    vec3 fill=normalize(vec3(.64,.35,.67));
    vec3 r=m.color*(.47+.27*sat(.52+.48*n.y))*ambientOcclusion;
    r+=sourceLight(m,-ray,key,vec3(1.16,1.10,1.02))*ambientOcclusion;
    r+=sourceLight(m,-ray,fill,vec3(.46,.50,.58));
    vec3 rim=normalize(vec3(.18,.55,-.81));
    r+=sourceLight(m,-ray,rim,vec3(.28,.26,.22));
    r+=m.water*m.grain*.52*smoothstep(.30,.87,dot(m.normal,key))*
       smoothstep(.48,.91,dot(m.normal,normalize(key-ray)));
    return max(vec3(0.),r*uMaterial.z);
}
float groundVisibility(vec3 p,vec3 light) {
    float t=.04, visibility=1.;
    for(int i=0;i<18;i++) {
        float d=objectDistance(p+t*light);
        if(d < .002) return 0.;
        visibility=min(visibility,4.2*d/t);
        t+=clamp(d,.022,.39);
        if(t>3.5) break;
    }
    return sat(visibility);
}
vec3 studioBackground(vec3 eye,vec3 ray,vec2 screen) {
    float vignette=.94-.115*smoothstep(.18,1.7,length(screen*vec2(.7,.82)));
    vec3 background=vec3(vignette,vignette*.997,vignette*.991);
    if(ray.y<-.006) {
        // The continuous cyclorama background is shared with the receiver
        // plane; only the projected lighting term is evaluated on the floor.
        float height=(uCase == 1 ? -.965 : -1.02)*uScale.y;
        float distance=(height-eye.y)/ray.y;
        if(distance>0.) {
            vec3 p=eye+distance*ray;
            vec2 q=p.xz-vec2(.38,-.30);
            float halo=1.-smoothstep(.63,2.45,length(q));
            if(halo>0.) {
                float shadow=groundVisibility(p+vec3(0.,.012,0.),normalize(vec3(.28,.87,.40)));
                float penumbra=pow(1.-shadow,1.36)*halo;
                float contact=exp(-dot(p.xz,p.xz)*4.8);
                background*=1.-.31*penumbra-.15*contact;
            }
        }
    }
    return background;
}
vec3 sampleRay(vec2 coord) {
    vec2 screen=(2.*coord-uResolution)/uResolution.y;
    vec3 forward=normalize(uTarget-uEye);
    vec3 right=normalize(cross(forward,vec3(0,1,0)));
    vec3 up=normalize(cross(right,forward));
    vec3 ray=normalize(screen.x*right+screen.y*up+forward*uLens);
    vec2 range=boundsHit(uEye,ray);
    float t=hitStone(uEye,ray,range);
    if(t<0.) return studioBackground(uEye,ray,screen);
    vec3 p=uEye+t*ray;
    float footprint=max(.0008,2.*t/(uResolution.y*uLens));
    vec3 n=shapeNormal(p,max(.0019,footprint*.34));
    Surface m=evaluateMaterial(p,n,footprint);
    if(uView==1) return m.color;
    if(uView==2) return pow(m.normal*.5+.5,vec3(2.2));
    if(uView==3) return vec3(pow(m.rough,2.2));
    if(uView==4) return vec3(pow(m.mask,2.2));
    return studioStone(m,p,n,ray);
}
void main() {
    vec2 point=gl_FragCoord.xy;
    vec3 linear;
    if(uSamples<=1) {
        linear=sampleRay(point);
    } else {
        linear=.25*(sampleRay(point+vec2(-.25,-.25))+
                    sampleRay(point+vec2(.25,-.25))+
                    sampleRay(point+vec2(-.25,.25))+
                    sampleRay(point+vec2(.25,.25)));
    }
    vec3 encoded=pow(clamp(linear,0.,1.),vec3(1./2.2));
    outColor=vec4(encoded,1.);
}
