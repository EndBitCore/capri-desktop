'use strict';

// An explicit selection is never replaced with a different model.
function selectedVision(name, models) {
  if (!name) return { explicit:false, model:null, error:'' };
  const model=(models || []).find(item => item.name === name);
  if (!model) return {explicit:true,model:null,error:`Модель зрения «${name}» не найдена в папке моделей.`};
  if (!model.eyes) return {explicit:true,model:null,error:`У модели «${name}» не найден совместимый файл mmproj. Добавьте его или выберите другую модель зрения.`};
  return {explicit:true,model,error:''};
}
module.exports={selectedVision};
