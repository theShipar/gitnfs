// Shared display-space treatment. Low quality applies it in material shaders,
// high quality applies it once after the existing linear lighting passes.
export const printArt = `
uniform float inkAmount;
vec3 screenPrint(vec3 rgb){
  float l=dot(rgb,vec3(.23,.65,.12));
  vec2 xy=gl_FragCoord.xy;
  vec2 grid=mat2(.866,-.5,.5,.866)*xy;
  float dots=1.-smoothstep(.11,.32,length(fract(grid/6.)-.5));
  float hatch=1.-smoothstep(.35,1.45,abs(mod(xy.x+xy.y*.71,8.)-4.));
  float shadow=1.-smoothstep(.12,.54,l);
  float mid=smoothstep(.15,.53,l)*(1.-smoothstep(.66,.98,l));
  float band=floor(l*6.)+smoothstep(.39,.61,fract(l*6.));
  vec3 pigment=mix(vec3(l),rgb,1.28)+vec3(.036,-.018,.092)*shadow;
  pigment+=vec3(.052,.009,-.042)*smoothstep(.58,.95,l);
  pigment+=.45*(band/6.-l);
  pigment-=.095*mid*dots+.12*shadow*hatch;
  vec3 printed=clamp(pigment,vec3(.036,.038,.092),vec3(1.));
  float chroma=max(rgb.r,max(rgb.g,rgb.b))-min(rgb.r,min(rgb.g,rgb.b));
  float neutralShadow=(1.-smoothstep(.025,.09,chroma))*shadow;
  printed=mix(printed,vec3(max(.025,l-.031*hatch)),neutralShadow);
  return mix(rgb,printed,inkAmount);
}`
