// OpenCV 4.10's Emscripten bindings generate JS at runtime. Use ordinary
// closures instead, keeping MV3's default ban on dynamic JS in every page.
export function staticBindings(source: string, id: string) {
  const path = id.replaceAll("\\", "/");
  // Use our own worker pool. Feed OpenCV pixels without relying on DOM APIs.
  if (path.endsWith("/@paddleocr/paddleocr-js/dist/index.mjs")) {
    return source
      .replaceAll(
        'document.createElement("canvas")',
        "new OffscreenCanvas(1,1)",
      )
      .replace(
        "cv.imread(canvas)",
        "cv.matFromImageData(ctx.getImageData(0,0,canvas.width,canvas.height))",
      )
      .replace(
        /return \(\(\) => \{ const _w = new URL\([^]*?\}\); \}\)\(\);/,
        'throw Error("KrawTIE uses document mode only")',
      );
  }
  if (!path.endsWith("/@techstark/opencv-js/dist/opencv.js")) return;
  function replace(name: string, end: string, body: string) {
    const start = source.indexOf("function " + name + "(");
    const stop = source.indexOf(end, start);
    if (start === -1 || stop === -1)
      throw Error("Review the OpenCV version and binding glue");
    source =
      source.slice(0, source.indexOf("{", start) + 1) +
      body +
      source.slice(stop);
  }
  replace(
    "createNamedFunction",
    "}function ",
    `
 const fn=function(...args){return body.apply(this,args)}
 return Object.defineProperty(fn,"name",{value:makeLegalFunctionName(name)})
 `,
  );
  replace(
    "makeDynCaller",
    "}var fp;",
    `return (...args)=>dynCall(rawFunction,...args)`,
  );
  replace(
    "craftInvokerFunction",
    "}function ",
    `
 const isMethod=argTypes[1]!==null && classType!==null
 const types=argTypes.slice(isMethod?1:2)
 const stack=types.some(t=>t.destructorFunction===undefined)
 return createNamedFunction(humanName,function(...values){
 if(values.length!==argTypes.length-2)throwBindingError(humanName+" received an invalid argument count")
 if(isMethod)values.unshift(this)
 const destructors=stack?[]:null
 const wire=types.map((t,i)=>t.toWireType(destructors,values[i]))
 const result=cppInvokerFunc(cppTargetFunc,...wire)
 if(stack)runDestructors(destructors)
 else types.forEach((t,i)=>{if(t.destructorFunction)t.destructorFunction(wire[i])})
 if(argTypes[0].name!=="void")return argTypes[0].fromWireType(result)
 })
 `,
  );
  replace(
    "__emval_get_method_caller",
    "}function ",
    `
 const [ret,...types]=__emval_lookupTypes(argCount,argTypes)
 return __emval_addMethodCaller(function(handle,name,destructors,ptr){
 const values=types.map(t=>{
 const value=t.readValueFromPointer(ptr)
 ptr+=t.argPackAdvance
 return value
 })
 const result=handle[name](...values)
 types.forEach((t,i)=>{if(t.deleteObject)t.deleteObject(values[i])})
 if(!ret.isVoid)return ret.toWireType(destructors,result)
 })
 `,
  );
  return source;
}
