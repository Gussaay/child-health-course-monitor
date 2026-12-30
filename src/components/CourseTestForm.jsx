// src/components/CourseTestForm.jsx
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { questionSet, askedIn } from '../utils/courseForms.js';
import { withCourseForms } from '../hooks/useCourseForms';
import { isEencKind, subCourseKindOf, testModuleOf } from '../utils/subCourseKinds.js';
import { useSubCourseDocs } from '../hooks/useSubCourses';
import {
    Card, PageHeader, Button, FormGroup, Select, Spinner, Input, Modal, CardBody, CardFooter, Table, EmptyState, FormActions
} from "./CommonComponents"; 
import {
    JOB_TITLES_ETAT, JOB_TITLES_EMONC, STATE_LOCALITIES,
    isFederalCourse, isFederalValue, getAllStateOptions, getLocalityOptionsForState
} from './constants.js';
import {
    listHealthFacilities,
    upsertParticipantTest, 
    deleteParticipantTest,
    repairParticipantScoreFields
} from '../data.js';
import { Edit, Trash2, PlusCircle, Eye, Share2, CheckCircle, Save, Check, X, AlertTriangle, Search } from 'lucide-react'; 
import { notify, confirmDialog } from './dialogs';
import { useTranslation } from 'react-i18next';
import { publicBaseUrl } from '../utils/publicLink';
import { useLeaveGuard, leaveForm } from '../utils/leaveGuard';
import { textIncludes } from '../utils/textSearch';
import { participantPlace } from '../utils/participantAffiliation';
import { isPracticeParticipant } from '../utils/practiceParticipants';
import FormPdfButton from './FormPdfButton';
import { NameLanguageFields } from './NameLanguageFields';
import { participantNameOnly } from './constants';

export const EENC_TEST_QUESTIONS = [
    { id: 'q1', text: '1. Delivering in the supine position during second stage of labour is best.', type: 'mc', options: [{ id: 'a', text: 'True' }, { id: 'b', text: 'False' }], correctAnswer: 'b' },
    { id: 'q2', text: '2. Applying fundal pressure (pushing down on the top of the uterus) is an effective means of supporting labour.', type: 'mc', options: [{ id: 'a', text: 'True' }, { id: 'b', text: 'False' }], correctAnswer: 'b' },
    { id: 'q3', text: '3. After a baby is born, you should call out the time of birth (accurate to minute and second), then what?', type: 'mc', options: [{ id: 'a', text: 'Clamp and cut the cord.' }, { id: 'b', text: 'Thoroughly dry the baby.' }, { id: 'c', text: 'Suction the baby’s mouth and nose.' }, { id: 'd', text: 'Hold the baby upside-down to let out the secretion' }], correctAnswer: 'b' },
    { id: 'q4', text: '4. During thorough drying and stimulation of the baby, your rapid assessment shows she is crying. What is your next action?', type: 'mc', options: [{ id: 'a', text: 'Suction the baby’s mouth and nose.' }, { id: 'b', text: 'Clamp and cut the cord.' }, { id: 'c', text: 'Place the baby in skin-to-skin contact with the mother.' }, { id: 'd', text: 'Place the baby onto the breast.' }], correctAnswer: 'c' },
    { id: 'q5', text: '5. For which reason(s)should the baby’s mouth and nose be suctioned after thorough drying?', type: 'mc', options: [{ id: 'a', text: 'The baby is breathing and the amniotic fluid is thickly stained with meconium and the baby is covered in meconium.' }, { id: 'b', text: 'The baby is not breathing and the amniotic fluid is thickly stained with meconium and the baby is covered in meconium.' }, { id: 'c', text: 'The baby is not breathing and there is no airway obstruction visible.' }, { id: 'd', text: 'All of the above.' }], correctAnswer: 'b' },
    { id: 'q6', text: '6. Any baby is ready to breast feed immediately after birth.', type: 'mc', options: [{ id: 'a', text: 'True' }, { id: 'b', text: 'False' }], correctAnswer: 'b' },
    { id: 'q7', text: '7. What is the approximate capacity of a newborn\'s stomach? Circle A, B, C or D.', type: 'mc', imageSrc: '/eenc-q7.jpg', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }, { id: 'd', text: 'D' }], correctAnswer: 'd' },
    { 
        id: 'q8', 
        text: '8. Which of the following is an early feeding cue in a healthy newborn?', 
        type: 'mc', 
        options: [
            { id: 'a', text: 'Strong crying with vigorous limb movements' }, 
            { id: 'b', text: 'Opening the mouth, rooting, tonguing, and drooling saliva' }, 
            { id: 'c', text: 'Sleeping quietly with occasional sucking movements.' }
        ], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q9', 
        text: '9. Which of the following best indicates good attachment during breastfeeding?', 
        type: 'mc', 
        options: [
            { id: 'a', text: 'The baby is close to and facing the mother.' }, 
            { id: 'b', text: 'The baby\'s mouth is wide open, with the chin touching the breast' }, 
            { id: 'c', text: 'The baby is well supported, with the head and neck kept straight.' }
        ], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q10', 
        text: '10. Which of the following is the most appropriate first step to improve ineffective bag-and-mask ventilation?', 
        type: 'mc', 
        options: [
            { id: 'a', text: 'Increase the ventilation pressure immediately.' }, 
            { id: 'b', text: 'Reposition the baby\'s head and improve the mask seal before giving additional breaths' }, 
            { id: 'c', text: 'Start chest compressions if the baby is not crying.' }
        ], 
        correctAnswer: 'b' 
    },
    { id: 'q11', text: '11. When does a baby need bag-and-mask ventilation? After thorough drying for 30 seconds, the baby is:', type: 'mc', options: [{ id: 'a', text: 'Not breathing.' }, { id: 'b', text: 'Having difficulty breathing (gas ping respirations).' }, { id: 'c', text: 'Breathing but limp and very pale or blue in colour.' }, { id: 'd', text: 'All of the above.' }], correctAnswer: 'd' },
    { id: 'q12', text: '12. A baby required bag-and-mask ventilation for 2 minutes. You have stopped bag-and-mask ventilation. He is now crying, breathing without difficulty, pink, and the heart rate is > 100 beats per minute. What should you do now?', type: 'mc', options: [{ id: 'a', text: 'Place the baby in direct skin-to-skin contact with the mother/do routine newborn care.' }, { id: 'b', text: 'Move the baby to an observational area and monitor breathing every 10 minutes.' }, { id: 'c', text: 'Give oxygen by nasal cannula or mask.' }, { id: 'd', text: 'Do all of the above' }], correctAnswer: 'a' }
];

export const EMONC_NEONATAL_QUESTIONS = [
    { id: 'neo_q1', text: '13. The following is the most appropriate action for a newborn with Temp. 35.5 °C:', type: 'mc', options: [{id: 'a', text: 'Covering the head with a hat'}, {id: 'b', text: 'Covering the whole body with blankets'}, {id: 'c', text: 'Position skin-to-skin contact with the mother'}, {id: 'd', text: 'Warm the room'}], correctAnswer: 'c' },
    { id: 'neo_q2', text: '14. The most important measure to reduce infection in the neonatal unit is:', type: 'mc', options: [{id: 'a', text: 'Wash hands before nursing or medical procedures'}, {id: 'b', text: 'Wash hands before and after nursing or medical procedures'}, {id: 'c', text: 'Wearing gloves'}, {id: 'd', text: 'Prohibit mothers from visiting the unit'}], correctAnswer: 'b' },
    { id: 'neo_q3', text: '15. Regarding intravenous fluids prescribed for the neonate:', type: 'mc', options: [{id: 'a', text: 'Normal saline only is used in the first week.'}, {id: 'b', text: 'A term baby requires 80 ml/kg on day 1.'}, {id: 'c', text: 'A preterm requires 80 ml/kg on day 2.'}, {id: 'd', text: 'Dextrose 10% is usually given on days 1 and 2.'}], correctAnswer: 'd' },
    { id: 'neo_q4', text: '16. The following is true about neonatal convulsions:', type: 'mc', options: [{id: 'a', text: 'They are voluntary movements generated by the baby'}, {id: 'b', text: 'When familial, they affect only some of the family members'}, {id: 'c', text: 'Normal EEG excludes the occurrence of convulsions'}, {id: 'd', text: 'They have no complications'}], correctAnswer: 'b' },
    { id: 'neo_q5', text: '17. In symptomatic hypoglycemia, you have to give IV 10% dextrose:', type: 'mc', options: [{id: 'a', text: '5 ml/kg bolus of 50% dextrose'}, {id: 'b', text: '2 ml/kg bolus of 10% dextrose'}, {id: 'c', text: '2 ml/kg bolus of 5% dextrose'}, {id: 'd', text: '2 ml/kg at a rate of 1ml/min'}], correctAnswer: 'b' },
    { id: 'neo_q6', text: '18. Self-inflating bag (ambubag) should be used to resuscitate a newborn immediately if:', type: 'mc', options: [{id: 'a', text: 'There is no response to suction and stimulation after 30 seconds.'}, {id: 'b', text: 'There is peripheral cyanosis.'}, {id: 'c', text: 'There is blue asphyxia (primary apnea).'}, {id: 'd', text: 'The heart rate is 102/min at 30 seconds.'}], correctAnswer: 'a' },
    { id: 'neo_q7', text: '19. In case of meconium-stained liquor at birth:', type: 'mc', options: [{id: 'a', text: 'A crying baby with a 120/min pulse needs deep laryngeal suction.'}, {id: 'b', text: 'If the baby didn\'t start breathing after stimulation, an Ambu bag can be used.'}, {id: 'c', text: 'Use a laryngoscope to view the pharynx and larynx before the Ambu bag.'}, {id: 'd', text: 'Baby with 5 sec apnea needs an Ambu bag and chest compressions.'}], correctAnswer: 'b' },
    { id: 'neo_q8', text: '20. The following is true regarding birth weight in term newborn:', type: 'mc', options: [{id: 'a', text: '2.7 kg is a low birth weight.'}, {id: 'b', text: 'The weight decreases gradually in the first two weeks after birth.'}, {id: 'c', text: 'Hypoglycemia is the most important complication of low birth weight.'}, {id: 'd', text: 'Low birth weight babies are surfactant-deficient and prone to respiratory distress.'}], correctAnswer: 'c' },
    { id: 'neo_q9', text: '21. Regarding newborn temperature:', type: 'mc', options: [{id: 'a', text: 'A temperature of 36.3°C does not need intervention.'}, {id: 'b', text: 'A temperature of 37.5°C is abnormal.'}, {id: 'c', text: 'A temperature of 36.9°C is considered normal.'}, {id: 'd', text: 'Kangaroo nursing is suitable for a newborn with a weight of 2.8 kg.'}], correctAnswer: 'c' },
    { id: 'neo_q10', text: '22. Central cyanosis in neonates most likely occurs with:', type: 'mc', options: [{id: 'a', text: 'Hypoglycemia'}, {id: 'b', text: 'Hyperthermia'}, {id: 'c', text: 'Sepsis'}, {id: 'd', text: 'Congenital heart disease.'}], correctAnswer: 'd' },
    { id: 'neo_q11', text: '23. A common risk factor for neonatal infections is:', type: 'mc', options: [{id: 'a', text: 'Maternal Urinary Tract Infections'}, {id: 'b', text: 'Rupture of membranes 18 hours before delivery'}, {id: 'c', text: 'Hand washing only before touching the baby'}, {id: 'd', text: 'Maternal fever.'}], correctAnswer: 'd' },
    { id: 'neo_q12', text: '24. Which of the following leads to successful breastfeeding?', type: 'mc', options: [{id: 'a', text: 'Psychological preparation and intention to breastfeed'}, {id: 'b', text: 'Low income and the need for the mother to work'}, {id: 'c', text: 'Poor maternal feeding'}, {id: 'd', text: 'Use of a pacifier'}], correctAnswer: 'a' },
    { id: 'neo_q13', text: '25. Which of the following is true:', type: 'mc', options: [{id: 'a', text: 'In physiological jaundice, the color of the stool is pale'}, {id: 'b', text: 'Breast milk jaundice is serious and needs stopping breast feeding'}, {id: 'c', text: 'A high level of bilirubin on the second day can lead to deafness'}, {id: 'd', text: 'Neonatal jaundice on the first day is mostly caused by hepatitis'}], correctAnswer: 'c' },
    { id: 'neo_q14', text: '26. In neonatal hypernatremia, the maximum safe rate of Na+ fall is:', type: 'mc', options: [{id: 'a', text: '2 mmol/L/hr'}, {id: 'b', text: '1.5 mmol/L/hr'}, {id: 'c', text: '0.5 mmol/L/hr'}, {id: 'd', text: '5 mmol/day'}], correctAnswer: 'c' },
    { id: 'neo_q15', text: '27. The following is true about a self-inflating bag used in neonatal resuscitation:', type: 'mc', options: [{id: 'a', text: 'Without a reservoir, it gives 90% oxygen concentration'}, {id: 'b', text: 'It is usually used by the anesthetist in the theatre'}, {id: 'c', text: 'The usual volume of the bag is 250-500 ml'}, {id: 'd', text: 'The mask should cover the nose, mouth, and eyes'}], correctAnswer: 'c' }
];

export const EMONC_MATERNAL_QUESTIONS = [
    { id: 'mat_q1', text: '13. Rapid initial assessment should be carried out on all women of childbearing age who present with a problem.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q2', text: '14. A woman who suffers shock as a result of an obstetric emergency may have a fast, weak pulse.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q3', text: '15. A woman who has an unruptured ectopic pregnancy usually presents with collapse and weakness.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q4', text: '16. A pregnant woman who has severe anaemia typically presents with difficulty in breathing and wheezing.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q5', text: '17. Management of inevitable abortion when the pregnancy is greater than 16 weeks usually involves administration of ergometrine or misoprostol.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q6', text: '18. Manual vacuum aspiration (MVA) is an effective method for treatment of incomplete abortion if the uterine size is not greater than eight weeks.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q7', text: '19. Assessment of a woman who presents with vaginal bleeding after 22 weeks of pregnancy should be limited to abdominal examination.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q8', text: '20. Postpartum haemorrhage is defined as sudden bleeding after childbirth.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q9', text: '21. If bleeding is heavy in the case of abruptio placentae and the cervix is fully dilated, delivery should be assisted by vacuum extraction.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q10', text: '22. Continuous slow bleeding or sudden bleeding after childbirth requires early and aggressive intervention.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q11', text: '23. Absent foetal movements and foetal heart sounds, together with intra-abdominal and/or vaginal bleeding and severe abdominal pain, suggest ruptured uterus.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q12', text: '24. Active management of the third stage of labour should be practised only on women who have a history of postpartum haemorrhage.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q13', text: '25. If a retained placenta is undelivered after 30 minutes of oxytocin administration and controlled cord traction and the uterus is contracted, controlled cord traction and fundal pressure should be attempted.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q14', text: '26. If the cervix is dilated in the case of delayed (secondary) postpartum haemorrhage, dilatation and curettage should be performed to evacuate the uterus.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q15', text: '27. Hypertension in pregnancy can be associated with protein in the urine.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q16', text: '28. The presenting signs and symptoms of eclampsia include convulsions, diastolic blood pressure of 90mm Hg or more after 20 weeks gestation and proteinuria of 2+ or more.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q17', text: '29. A pregnant woman who is convulsing should be protected from injury by moving objects away from her.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q18', text: '30. The management of mild pre-eclampsia should include sedatives and tranquillizers.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q19', text: '31. The drug of choice for preventing and treating convulsions in severe pre-eclampsia and eclampsia is diazepam.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q20', text: '32. Cervical dilatation plotted to the right of the alert line on the partograph indicates unsatisfactory progress of labour.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q21', text: '33. Findings diagnostic of cephalo-pelvic disproportion are secondary arrest of descent of the head in the presence of good contractions.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q22', text: '34. If the active phase of labour is prolonged, delivery should be by Caesarean section.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q23', text: '35. It is recommended to first perform artificial rupture of membranes (if the membranes are intact) for induction of labour, except in clients with HIV.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q24', text: '36. Conditions for vacuum extraction are foetal head at least at 0 station or not more than 2/5 above the symphysis pubis and a fully dilated cervix.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q25', text: '37. Abdominal palpation to assess descent of the foetal head is equivalent to assessing descent using the station on vaginal examination.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q26', text: '38. A head that is felt in the flank on abdominal examination indicates a shoulder presentation or transverse lie.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q27', text: '39. When the foetal head is well flexed with occiput anterior or occiput transverse (in early labour), normal childbirth should be anticipated.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q28', text: '40. If labour is prolonged in the case of a breech presentation, a Caesarean section should be performed.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q29', text: '41. In the case of a single large foetus, delivery should be by Caesarean section.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q30', text: '42. A transverse uterine scar in a previous pregnancy is an indication for elective Caesarean section.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q31', text: '43. If pre-labour rupture of membranes occurs before 37 weeks gestation and there are no signs of infection, labour should be induced.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'b' },
    { id: 'mat_q32', text: '44. Meconium staining of amniotic fluid is seen frequently as the foetus matures and by itself is not an indicator of foetal distress.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q33', text: '45. Loin pain and/or tenderness may be present in acute pyelonephritis.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q34', text: '46. Breast pain and tenderness three to five days after childbirth is usually due to breast engorgement.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q35', text: '47. Lower abdominal pain and uterine tenderness, together with foul-smelling lochia, are characteristic of metritis.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' },
    { id: 'mat_q36', text: '48. When using a bag and mask to resuscitate a newborn, the newborn\'s neck must be slightly extended to open the airway.', type: 'mc', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctAnswer: 'a' }
];

export const ICCM_TEST_QUESTIONS = [
    { id: 'q1', text: '1. أي من الآتي علامة خطر تستوجب تحويلا عاجلا للمستشفى؟', type: 'mc', options: [{ id: 'a', text: 'حرارة خفيفة يوم واحد' }, { id: 'b', text: 'عدم القدرة على الشرب أو الرضاعة' }, { id: 'c', text: 'رشح بسيط' }, { id: 'd', text: 'سعال الثلاثة أيام' }], correctAnswer: 'b' },
    { id: 'q2', text: '2. التشنجات أثناء المرض الحالي تتطلب', type: 'mc', options: [{ id: 'a', text: 'علاج منزلي' }, { id: 'b', text: 'متابعة بعد يومين' }, { id: 'c', text: 'تحويل فوري' }], correctAnswer: 'c' },
    { id: 'q3', text: '3. عد التنفس يكون لمدة:', type: 'mc', options: [{ id: 'a', text: '15 ثانية' }, { id: 'b', text: '30 ثانية' }, { id: 'c', text: '60 ثانية' }], correctAnswer: 'c' },
    { id: 'q4', text: '4. تنفس سريع لطفل عمر 12 شهرًا هو على الأقل:', type: 'mc', options: [{ id: 'a', text: '40 نفس لكل دقيقة' }, { id: 'b', text: '50 نفس لكل دقيقة' }, { id: 'c', text: '60 نفس لكل دقيقة' }], correctAnswer: 'b' },
    { id: 'q5', text: '5. في الإسهال، أول قاعدة علاج منزلي', type: 'mc', options: [{ id: 'a', text: 'إيقاف السوائل' }, { id: 'b', text: 'زيادة السوائل بما فيها محلول معالجة الجفاف (محلول الارواء)' }, { id: 'c', text: 'مضاد حيوي' }], correctAnswer: 'b' },
    { id: 'q6', text: '6. الهدف من محلول معالجة الجفاف (ملح الارواء):', type: 'mc', options: [{ id: 'a', text: 'تقليل الحرارة' }, { id: 'b', text: 'تعويض الماء والأملاح المفقودة' }, { id: 'c', text: 'فتح الشهية' }], correctAnswer: 'b' },
    { id: 'q7', text: '7. طريقة إعطاء محلول معالجة الجفاف ملح الارواء) إذا تقiأ الطفل :', type: 'mc', options: [{ id: 'a', text: 'التوقف تماما' }, { id: 'b', text: 'كميات صغيرة متكررة بعد 5-10 دقائق' }, { id: 'c', text: 'جرعات كبيرة' }], correctAnswer: 'b' },
    { id: 'q8', text: '8. يعطى الزنك لكل الأطفال المصابين بالاسهال', type: 'mc', options: [{ id: 'a', text: 'حتى زوال الاسهال' }, { id: 'b', text: 'مدة 3 أيام' }, { id: 'c', text: 'مدة 10 ايام' }], correctAnswer: 'c' },
    { id: 'q9', text: '9. نتيجة اختبار الملاريا السريع إيجابي مع حمى دون علامات خطر تُصنف :', type: 'mc', options: [{ id: 'a', text: 'علاج منزلي باعطاء حبوب الكوارتم' }, { id: 'b', text: 'تحويل فوري' }, { id: 'c', text: 'لا يحتاج علاج' }], correctAnswer: 'a' },
    { id: 'q10', text: '10. عند تقيؤ جرعة الكوارتم خلال ساعة', type: 'mc', options: [{ id: 'a', text: 'لا يحتاج إعادة الجرعة' }, { id: 'b', text: 'تكرار نفس الجرعة' }, { id: 'c', text: 'زيادة الجرعة للضعف' }], correctAnswer: 'b' },
    { id: 'q11', text: '11. قراءة المواك حمراء تعني :', type: 'mc', options: [{ id: 'a', text: 'سوء تغذية متوسط' }, { id: 'b', text: 'لا توجد سوء تغذية' }, { id: 'c', text: 'سوء تغذية شديد وتحويل' }], correctAnswer: 'c' },
    { id: 'q12', text: '12. وذمة (ورم) القدمين الثنائية بعد ضغط الإبهام تشير إلى:', type: 'mc', options: [{ id: 'a', text: 'سوء تغذية شديد يحتاج علاج بالمنزل' }, { id: 'b', text: 'سوء تغذية شديد يحتاج تحويل عاجل الى المستشفى' }], correctAnswer: 'b' },
    { id: 'q13', text: '13. قبل تحويل طفل لديه علامة خطر ويستطيع الشرب', type: 'mc', options: [{ id: 'a', text: 'التجويل العاجل مع إعطاء ادوية ما قبل التحويل' }, { id: 'b', text: 'تحويل عاجل' }], correctAnswer: 'a' },
    { id: 'q14', text: '14. المتابعة لطفل كحة وتنفس سريع بعد بدء الأموكسيسيلين تكون بعد:', type: 'mc', options: [{ id: 'a', text: 'يومين' }, { id: 'b', text: 'أسبوع' }, { id: 'c', text: 'لا حاجة' }], correctAnswer: 'a' },
    { id: 'q15', text: '15. أي من العلامات التالية تعتبر علامة خطورة للطفل حديث الولادة', type: 'mc', options: [{ id: 'a', text: 'درجة حرارة اقل من 35.5' }, { id: 'b', text: 'إسهال' }], correctAnswer: 'a' }
];

export const SSNB_WARMER_TEST_QUESTIONS = [
    { id: 'q1', text: '1. ما هي الرعاية القياسية لتوفير الدف للاطفال حديثي الولادة حسب توصيات منظمة الصحة العالمية ؟', type: 'mc', options: [{ id: 'a', text: 'استخدام الدفايات الكهربائية' }, { id: 'b', text: 'استخدام الدفايات المتنقلة' }, { id: 'c', text: 'وضع الطفل ملتصقا جلد بجلد' }, { id: 'd', text: 'استخدام الملابس القطنية' }], correctAnswer: 'c' },
    { id: 'q2', text: '2. ما هي درجة الحرارة المناسبة للطفل حديث الولادة :', type: 'mc', options: [{ id: 'a', text: 'اكثر من 37 درجة' }, { id: 'b', text: 'من 36.5 الى 37.5 درجة' }, { id: 'c', text: 'اقل من 36.5 درجة' }], correctAnswer: 'b' },
    { id: 'q3', text: '3. ما هي اسباب استخدام الدفايات المتنقلة :', type: 'mc', options: [{ id: 'a', text: 'وضع كل الاطفال الخدج وناقصي الوزن' }, { id: 'b', text: 'استخدام الدفاية في حالة النقل من مكان لمكان' }], correctAnswer: 'b' },
    { id: 'q4', text: '4. في تقدير كم من الزمن سوف تحتفظ الدفاية بالحرارة عند وضع الطفل بداخلها', type: 'mc', options: [{ id: 'a', text: 'ساعة واحدة' }, { id: 'b', text: '4 ساعات - 6 ساعات' }, { id: 'c', text: 'اكثر من 10 ساعات' }], correctAnswer: 'b' },
    { id: 'q5', text: '5. كيف يتم تعقيم لبسة الدفاية', type: 'mc', options: [{ id: 'a', text: 'غسلها بالماء والصابون ثم المسح بالكجول قبل الاستخدام' }, { id: 'b', text: 'نقعها في محلول الكلور' }], correctAnswer: 'a' }
];

export const SSNB_SEPSIS_TEST_QUESTIONS = [
    { id: 'sep_q1', text: '1. Rupture of membranes is considered prolonged if it occurs before labor by:', type: 'mc', options: [{ id: 'a', text: '12 hours' }, { id: 'b', text: '18 hours' }, { id: 'c', text: '24 hours' }, { id: 'd', text: '36 hours' }], correctAnswer: 'b' },
    { id: 'sep_q2', text: '2. The most common source of postnatal infections in hospitalized newborns?', type: 'mc', options: [{ id: 'a', text: 'Contaminated I.V sets and cannulas' }, { id: 'b', text: 'Hand contamination by staff' }, { id: 'c', text: 'Incubators' }], correctAnswer: 'b' },
    { id: 'sep_q3', text: '3. What is the most common source for neonatal tetanus infection?', type: 'mc', options: [{ id: 'a', text: 'Birth canal colonization with bacteria' }, { id: 'b', text: 'Septic umbilical cord care measures' }, { id: 'c', text: 'Transmission through the placenta' }], correctAnswer: 'b' },
    { id: 'sep_q4', text: '4. The commonest bacteria that causes early neonatal sepsis is?', type: 'mc', options: [{ id: 'a', text: 'Staph aureus' }, { id: 'b', text: 'E. coli' }, { id: 'c', text: 'Listeria' }, { id: 'd', text: 'None of the above' }], correctAnswer: 'b' },
    { id: 'sep_q5', text: '5. A primigravida presents in labor at 38 weeks. She has temperature of 38.5°C. What is the best management?', type: 'mc', options: [{ id: 'a', text: 'Observe only' }, { id: 'b', text: 'Start intrapartum antibiotics' }, { id: 'c', text: 'Antibiotics after delivery only' }, { id: 'd', text: 'Immediate cesarean section' }], correctAnswer: 'b' },
    { id: 'sep_q6', text: '6. What is the best preventive measure to reduce hospital-acquired infections?', type: 'mc', options: [{ id: 'a', text: '1. Hand hygiene' }, { id: 'b', text: '2. Use of antibiotics' }, { id: 'c', text: '3. Environmental cleaning and hygiene' }, { id: 'd', text: '4. Safe injection practices' }], correctAnswer: 'a' },
    { id: 'sep_q7', text: '7. Signs of neonatal sepsis suspicion include:', type: 'mc', options: [{ id: 'a', text: 'Poor feeding, lethargy, or decreased activity' }, { id: 'b', text: 'Temperature instability and respiratory distress' }, { id: 'c', text: 'Irritability, severe jaundice, or poor perfusion' }, { id: 'd', text: 'All of the above' }], correctAnswer: 'd' },
    { id: 'sep_q8', text: '8. Use of antibiotics in suspected neonatal sepsis should be:', type: 'mc', options: [{ id: 'a', text: '1. Started only after culture results are available' }, { id: 'b', text: '2. Take culture and started empirically until culture results are reported' }, { id: 'c', text: '3. Given blindly according to previous experience' }, { id: 'd', text: '4. Initiated with broad-spectrum antibiotics regardless of results' }], correctAnswer: 'b' },
    { id: 'sep_q9', text: '9. Regarding negative blood culture:', type: 'mc', options: [{ id: 'a', text: '1. It excludes the diagnosis of sepsis' }, { id: 'b', text: '2. It is not a specific investigation' }, { id: 'c', text: '3. It must be correlated with clinical condition to diagnose sepsis' }, { id: 'd', text: '4. Stop antibiotics temporarily and collect another sample' }], correctAnswer: 'c' },
    { id: 'sep_q10', text: '10. Control measures when MDR (multidrug-resistant) bacteria are isolated:', type: 'mc', options: [{ id: 'a', text: '1. Isolate the patient, assign dedicated nurse and equipment, and ensure strict hand hygiene' }, { id: 'b', text: '2. Use gloves and disinfect the environment regularly' }, { id: 'c', text: '3. Discharge to the ward beside the mother' }, { id: 'd', text: '4. Report the case to the Ministry of Health' }], correctAnswer: 'a' }
];

// Vayu bubble CPAP pre/post test (Qusay, 2026-12-02): the 15 questions with their answer key.
export const SSNB_CPAP_TEST_QUESTIONS = [
    { id: 'cpap_q1', text: "1. What is the main aim of bubble CPAP?", type: 'mc', options: [{ id: 'a', text: "To deliver mandatory breaths to the newborn" }, { id: 'b', text: "To maintain alveolar recruitment and prevent alveolar collapse" }, { id: 'c', text: "To replace the need for oxygen therapy" }, { id: 'd', text: "To humidify inspired air only" }], correctAnswer: 'b' },
    { id: 'cpap_q2', text: "2. Which group of signs is typical of Respiratory Distress Syndrome in a newborn?", type: 'mc', options: [{ id: 'a', text: "Grunting, see-saw breathing, subcostal retractions" }, { id: 'b', text: "Fever, vomiting, abdominal distension" }, { id: 'c', text: "Jaundice, lethargy, poor feeding" }, { id: 'd', text: "Stridor, drooling, barking cough" }], correctAnswer: 'a' },
    { id: 'cpap_q3', text: "3. According to the course, prophylactic bCPAP is indicated for very preterm neonates of gestational age:", type: 'mc', options: [{ id: 'a', text: "< 28 weeks" }, { id: 'b', text: "< 30 weeks" }, { id: 'c', text: "< 32 weeks" }, { id: 'd', text: "< 37 weeks" }], correctAnswer: 'c' },
    { id: 'cpap_q4', text: "4. All of the following are listed indications for bCPAP in newborns EXCEPT:", type: 'mc', options: [{ id: 'a', text: "Transient Tachypnea of the Newborn (TTN)" }, { id: 'b', text: "Meconium aspiration syndrome" }, { id: 'c', text: "Post-extubation respiratory support" }, { id: 'd', text: "Congenital diaphragmatic hernia" }], correctAnswer: 'd' },
    { id: 'cpap_q5', text: "5. A 4-month-old infant has moderate to severe respiratory distress. All of the following are listed infant indications for bCPAP EXCEPT:", type: 'mc', options: [{ id: 'a', text: "Bronchiolitis" }, { id: 'b', text: "Congestive heart failure" }, { id: 'c', text: "Pneumothorax" }, { id: 'd', text: "Pneumonia" }], correctAnswer: 'c' },
    { id: 'cpap_q6', text: "6. bCPAP should be used with CAUTION in which newborn?", type: 'mc', options: [{ id: 'a', text: "Preterm baby with apnea of prematurity" }, { id: 'b', text: "Term baby with cleft palate" }, { id: 'c', text: "Newborn with perinatal asphyxia" }, { id: 'd', text: "Very low birth weight neonate" }], correctAnswer: 'b' },
    { id: 'cpap_q7', text: "7. The Vayu bCPAP system provides all of the following EXCEPT:", type: 'mc', options: [{ id: 'a', text: "Flow" }, { id: 'b', text: "Supplemental oxygen and pressure" }, { id: 'c', text: "Humidification" }, { id: 'd', text: "Mandatory ventilator breaths" }], correctAnswer: 'd' },
    { id: 'cpap_q8', text: "8. Which statement about water in the Vayu bCPAP jars is CORRECT?", type: 'mc', options: [{ id: 'a', text: "Humidifier: clean water; pressure generator: sterile water" }, { id: 'b', text: "Humidifier: sterile water, refilled every 6–8 hours; pressure generator: clean water" }, { id: 'c', text: "Both jars: clean water, replaced every 72 hours" }, { id: 'd', text: "Both jars: sterile water, refilled only when empty" }], correctAnswer: 'b' },
    { id: 'cpap_q9', text: "9. The filter disk of the Vayu bCPAP system should be replaced:", type: 'mc', options: [{ id: 'a', text: "Every 72 hours only" }, { id: 'b', text: "Only when it becomes discoloured" }, { id: 'c', text: "Every 24 hours (or sooner if discoloured) AND after each patient" }, { id: 'd', text: "Once a week regardless of use" }], correctAnswer: 'c' },
    { id: 'cpap_q10', text: "10. A baby is on Vayu bCPAP connected to an oxygen cylinder. Why must the cylinder pressure gauge be checked regularly?", type: 'mc', options: [{ id: 'a', text: "If the cylinder is nearing empty, the system will not function properly" }, { id: 'b', text: "To calculate the FiO2 being delivered" }, { id: 'c', text: "To decide when to wean the baby" }, { id: 'd', text: "To know when to refill the humidifier" }], correctAnswer: 'a' },
    { id: 'cpap_q11', text: "11. During monitoring, you notice intermittent bubbling in the pressure generator. Which parameter should you readjust?", type: 'mc', options: [{ id: 'a', text: "FiO2 on the blender scale" }, { id: 'b', text: "Flow" }, { id: 'c', text: "Pressure (wand depth)" }, { id: 'd', text: "Humidifier water level" }], correctAnswer: 'b' },
    { id: 'cpap_q12', text: "12. A doctor wants to raise the FiO2 of a baby on Vayu bCPAP and increases the oxygen flow. Which statement is correct?", type: 'mc', options: [{ id: 'a', text: "This is correct; FiO2 increases with flow" }, { id: 'b', text: "FiO2 is determined by the scale on the blender and is not dependent on flow" }, { id: 'c', text: "FiO2 is determined by the pressure generator depth" }, { id: 'd', text: "FiO2 can only be changed by changing the oxygen source" }], correctAnswer: 'b' },
    { id: 'cpap_q13', text: "13. A baby on bCPAP has continuous bubbling and SpO2 in target range, but work of breathing is increasing. Which parameter is adjusted according to work of breathing?", type: 'mc', options: [{ id: 'a', text: "Flow" }, { id: 'b', text: "FiO2" }, { id: 'c', text: "Pressure" }, { id: 'd', text: "Humidifier temperature" }], correctAnswer: 'c' },
    { id: 'cpap_q14', text: "14. To prevent nasal injury on bCPAP, which practice is recommended?", type: 'mc', options: [{ id: 'a', text: "Inspect every 12 hours and keep prongs tight against the septum" }, { id: 'b', text: "Inspect every 3–4 hours, keep skin dry, and ensure 2–3 mm between bridge and septum" }, { id: 'c', text: "Suction routinely every hour" }, { id: 'd', text: "Keep the skin around the nose moist with water" }], correctAnswer: 'b' },
    { id: 'cpap_q15', text: "15. When using the Vayu Oxygen Blender System for low-flow oxygen in a neonate, which is CORRECT?", type: 'mc', options: [{ id: 'a', text: "Target SpO2 above 88% using the lowest oxygen concentration possible; humidification is not required at standard flow rates" }, { id: 'b', text: "Target SpO2 of 100% using 100% oxygen" }, { id: 'c', text: "Humidification is always required, and prongs should cover 100% of the nares" }, { id: 'd', text: "Flow should be set at 2–4 LPM" }], correctAnswer: 'a' },
];

export const IMNCI_TEST_QUESTIONS = [
    { id: 'q1', text: '1. Which of the following signs are "general danger sign" in a sick child aged 2 months up to five years?', type: 'mc', options: [{ id: 'a', text: 'Axillary temperature ≥39.0°c' }, { id: 'b', text: 'Lethargy' }, { id: 'c', text: 'Blood in the stool' }, { id: 'd', text: 'Axillary temperature ≥37.5°c for more than 7 days' }], correctAnswer: 'b' },
    { id: 'q2', text: '2. All of the following are the main causes of mortality in under-five children in the country except?', type: 'mc', options: [{ id: 'a', text: 'Diarrheal diseases' }, { id: 'b', text: 'Pneumonia' }, { id: 'c', text: 'Road traffic injuries' }, { id: 'd', text: 'Malnutrition' }], correctAnswer: 'c' },
    { id: 'q3', text: '3. For which setting are the IMCI guidelines suitable for use?', type: 'mc', options: [{ id: 'a', text: 'Inpatient ward of a district hospital' }, { id: 'b', text: 'Critical care services (PICUs, NICUs…)' }, { id: 'c', text: 'First-level health facilities' }, { id: 'd', text: 'Inpatient ward of a specialized hospital' }], correctAnswer: 'c' },
    { id: 'q4', text: '4. All of the following are needed to count the respiratory rate correctly in a child with cough except?', type: 'mc', options: [{ id: 'a', text: 'child should be calm' }, { id: 'b', text: 'the count should always be repeated' }, { id: 'c', text: 'the count should be for a full minute' }, { id: 'd', text: 'A timer should be used' }], correctAnswer: 'b' },
    { id: 'q5', text: '5. Which of the following statements best describes wheezing?', type: 'mc', options: [{ id: 'a', text: 'It is a harsh sound during inspiration' }, { id: 'b', text: 'It is a soft musical sound that is heard during the expiration' }, { id: 'c', text: 'It is a soft musical sound during inspiration' }, { id: 'd', text: 'If heard leaning close to the child\'s mouth, it should be confirmed by auscultation' }], correctAnswer: 'b' },
    { id: 'q6', text: '6. Which of the following signs would make you classify a 5-month-old child with difficulty breathing as having severe pneumonia or very severe disease?', type: 'mc', options: [{ id: 'a', text: 'restlessness' }, { id: 'b', text: 'vomiting' }, { id: 'c', text: 'irritability' }, { id: 'd', text: 'stridor in a calm baby' }], correctAnswer: 'd' },
    { id: 'q7', text: '7. Which of the following signs in a 12-month-old child with a cough are an indication for urgent referral?', type: 'mc', options: [{ id: 'a', text: 'severe palmar pallor' }, { id: 'b', text: 'respiratory rate of 65 per minute' }, { id: 'c', text: 'axillary temperature ≥ 39.0°c' }, { id: 'd', text: 'restlessness' }], correctAnswer: 'a' },
    { id: 'q8', text: '8. To classify dehydration status for an 8-month-old child with diarrhea all of the following signs are needed except?', type: 'mc', options: [{ id: 'a', text: 'lethargic or unconscious' }, { id: 'b', text: 'skin pinch returns back slowly' }, { id: 'c', text: 'more than 3 watery stools' }, { id: 'd', text: 'restless, irritable' }], correctAnswer: 'c' },
    { id: 'q9', text: '9. How do you classify a 23-month-old child who has been having diarrhea for 5 days has no general danger signs, is alert, has no sunken eyes, and drinks normally, and in whom the skin pinch goes back slowly?', type: 'mc', options: [{ id: 'a', text: 'severe dehydration' }, { id: 'b', text: 'some dehydration' }, { id: 'c', text: 'no dehydration' }, { id: 'd', text: 'persistent diarrhea' }], correctAnswer: 'c' },
    { id: 'q10', text: '10. How do you classify a 3-year-old child who has a history of fever for 2 days, has an axillary temperature of 39.5°c, and in whom there is resistance when you try to bend his neck forward toward his chest?', type: 'mc', options: [{ id: 'a', text: 'very severe febrile disease' }, { id: 'b', text: 'malaria' }, { id: 'c', text: 'fever– malaria unlikely' }, { id: 'd', text: 'mastoiditis' }], correctAnswer: 'a' },
    { id: 'q11', text: '11. Which of the following signs classify a 3-year-old child as having mastoiditis?', type: 'mc', options: [{ id: 'a', text: 'pus draining from the ear for 5 days' }, { id: 'b', text: 'redness of ear pinna (auricle)' }, { id: 'c', text: 'tender swelling behind the ear' }, { id: 'd', text: 'ear pain' }], correctAnswer: 'c' },
    { id: 'q12', text: '12. Which of the following signs are used to classify the child as having SAM malnutrition?', type: 'mc', options: [{ id: 'a', text: 'mouth ulcers' }, { id: 'b', text: 'edema of both feet' }, { id: 'c', text: 'skin pigmentation' }, { id: 'd', text: 'Hair changes' }], correctAnswer: 'b' },
    { id: 'q13', text: '13. In a 12-month-old child with cough and diarrhea, which of the following signs is an indication for urgent referral?', type: 'mc', options: [{ id: 'a', text: 'restless, irritable' }, { id: 'b', text: 'respiratory rate of 65 per minute' }, { id: 'c', text: 'axillary temperature ≥ 39.0°c' }, { id: 'd', text: 'child unable to breastfeed' }], correctAnswer: 'd' },
    { id: 'q14', text: '14. Which of the following statements are true?', type: 'mc', options: [{ id: 'a', text: 'a child who is immunocompromised should not be given BCG vaccine' }, { id: 'b', text: 'a child who has a fever should not be immunized' }, { id: 'c', text: 'a child who is being referred for severe classification should be immunized before referral.' }, { id: 'd', text: 'a child who is low weight should not be immunized' }], correctAnswer: 'a' },
    { id: 'q15', text: '15. Which treatment is not given to a 2-year-old child who is having convulsions at the PHC health facility?', type: 'mc', options: [{ id: 'a', text: 'diazepam rectally' }, { id: 'b', text: 'first dose of an appropriate antibiotic' }, { id: 'c', text: 'first dose of IV calcium' }, { id: 'd', text: 'sugar water to prevent low blood sugar' }], correctAnswer: 'c' },
    { id: 'q16', text: '16. How can a zinc tablet be given? All of the following are correct except?', type: 'mc', options: [{ id: 'a', text: 'dissolved in a small amount of expressed breast milk' }, { id: 'b', text: 'dissolved in ORS' }, { id: 'c', text: 'dissolved in clean water' }, { id: 'd', text: 'let the child chew it if less than 12 months old' }], correctAnswer: 'd' },
    { id: 'q17', text: '17. 4 yr-old child classified as having pneumonia which dose of amoxicillin syrup 250mg/5ml is correct?', type: 'mc', options: [{ id: 'a', text: '15 ml every 12 hours for 5 days' }, { id: 'b', text: '10 ml every 8 hours for 5 days' }, { id: 'c', text: '5 ml every 12 hours for 5 days' }, { id: 'd', text: '15 ml every 8 hours for 5 days' }], correctAnswer: 'a' },
    { id: 'q18', text: '18. How do you classify a 4-day-old newborn who has yellow palms and soles?', type: 'mc', options: [{ id: 'a', text: 'severe jaundice' }, { id: 'b', text: 'jaundice' }, { id: 'c', text: 'local bacterial infection' }, { id: 'd', text: 'no jaundice' }], correctAnswer: 'a' },
    { id: 'q19', text: '19. Which of the following are criteria for good positioning of the baby to his mother?', type: 'mc', options: [{ id: 'a', text: 'chin touching the breast' }, { id: 'b', text: 'mouth wide open' }, { id: 'c', text: 'baby held close to his mother\'s body' }, { id: 'd', text: 'lower lip turned in' }], correctAnswer: 'c' },
    { id: 'q20', text: '20. How do you classify a 5-day-old infant who has severe chest indrawing and an axillary temperature of 36.8°c?', type: 'mc', options: [{ id: 'a', text: 'very severe disease or possible serious bacterial infection' }, { id: 'b', text: 'local bacterial infection' }, { id: 'c', text: 'severe disease or local bacterial infection unlikely' }, { id: 'd', text: 'fever– malaria unlikely' }], correctAnswer: 'a' }
];

export const ETAT_TEST_QUESTIONS = [
    { 
        id: 'q1', 
        text: '1. ماذا يعني مصطلح "الفرز " (triage)؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'تقديم العلاج الفوري لجميع المرضى' }, { id: 'b', text: 'تصنيف المرضى إلى مجموعات حسب أولوية الاحتياج' }, { id: 'c', text: 'تصنيف المرضى إلى مجموعات حسب الموارد المتاحة' }, { id: 'd', text: 'الإجابتان (ب و ت) معا' }], 
        correctAnswer: 'd' 
    },
    { 
        id: 'q2', 
        text: '2. في منهجية ABCD في ETAT، ما الذي يمثله الحرف "C"؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'الدورة الدموية والغيبوبة' }, { id: 'b', text: 'الوعي والتشنجات' }, { id: 'c', text: 'الدورة الدموية والغيبوبة والتشنجات' }, { id: 'd', text: 'الدورة الدموية والوعي' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q3', 
        text: '3. أي من العلامات التالية تعتبر علامة طارئة؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'رضيع صغير جدًا (أقل من شهرين)' }, { id: 'b', text: 'ضيق تنفس شديد' }, { id: 'c', text: 'ارتفاع درجة الحرارة (حمى شديدة)' }, { id: 'd', text: 'شحوب شديد' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q4', 
        text: '4. إذا ظهرت على الطفل علامات طارئة، ما الذي يجب فعله أولاً؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'الاتصال بالطبيب أو الكادر الصحي الأقدم' }, { id: 'b', text: 'البدء فوراً بالعلاج الطارئ' }, { id: 'c', text: 'إكمال إجراءات التسجيل' }, { id: 'd', text: 'تقييم العلامات ذات الأولوية' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q5', 
        text: '5. ما هي الخطوات الثلاث للتحقق من مجرى التنفس والتنفس؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'انظر، استمع، وتحسس' }, { id: 'b', text: 'اسأل، قيم، افعل' }, { id: 'c', text: 'افتح، نظف، ساعد على التنفس' }, { id: 'd', text: 'ضع بوضعية جيدة، أشفط، أعطِ الأكسجين' }], 
        correctAnswer: 'a' 
    },
    { 
        id: 'q6', 
        text: '6. في حالة اشتباه إصابة في رقبة الطفل، كيف يجب فتح مجرى التنفس؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'رفع الذقن' }, { id: 'b', text: 'إمالة الرأس للخلف' }, { id: 'c', text: 'دفع الفك السفلي لأعلى' }, { id: 'd', text: 'مد الرقبة' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q7', 
        text: '7. ما هو معدل تدفق الأكسجين المبدئي الذي يجب إعطاءه لرضيع عمره أقل من سنة؟', 
        type: 'mc', 
        options: [{ id: 'a', text: '0.5–1 لتر/دقيقة' }, { id: 'b', text: '1–2 لتر/دقيقة' }, { id: 'c', text: '2–4 لتر/دقيقة' }, { id: 'd', text: '4–6 لتر/دقيقة' }], 
        correctAnswer: 'a' 
    },
    { 
        id: 'q8', 
        text: '8. أي مما يلي يعتبر علامة على ضيق التنفس الشديد؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'إنسحاب الصدر الخفيف للداخل' }, { id: 'b', text: 'توسع فتحتي الأنف مع التنفس' }, { id: 'c', text: 'إيماءة الرأس مع كل شهيق' }, { id: 'd', text: 'تسارع التنفس دون علامات ضيق' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q9', 
        text: '9. ما هو الزمن الطبيعي لعودة الامتلاء الشعيري؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'أقل من ثانية واحدة' }, { id: 'b', text: 'أقل من 3 ثوانٍ' }, { id: 'c', text: 'أقل من 5 ثوانٍ' }, { id: 'd', text: 'أقل من 7 ثوانٍ' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q10', 
        text: '10. إذا لم تتمكن من جس النبض الكعبري لدى طفل كبير، فأي نبض يجب التحقق منه بعد ذلك؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'النبض الفخذي' }, { id: 'b', text: 'النبض العضدي' }, { id: 'c', text: 'النبض السباتي' }, { id: 'd', text: 'النبض المأبضي' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q11', 
        text: '11. ما هو السائل الأولي الذي يعطى لعلاج الصدمة لدى الطفل جيد التغذية؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'محلول جلوكوز 5%' }, { id: 'b', text: 'رينجر لاكتات' }, { id: 'c', text: 'محلول ملحي نصف عياري' }, { id: 'd', text: 'ريسومال' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q12', 
        text: '12. كم مقدار السائل الذي تعطيه لطفل ليس لديه سو التغذية، عمره سنة (11 كجم) كجرعة أولى سريعة لعلاج صدمة فقد السوائل؟', 
        type: 'mc', 
        options: [{ id: 'a', text: '110 مل' }, { id: 'b', text: '220 مل' }, { id: 'c', text: '330 مل' }, { id: 'd', text: '440 مل' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q13', 
        text: '13. ماذا يعني الحرف "P" في مقياس AVPU؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'الاستجابة للألم' }, { id: 'b', text: 'وجود النبض' }, { id: 'c', text: 'تفاعل الحدقتين' }, { id: 'd', text: 'وعي جزئي' }], 
        correctAnswer: 'a' 
    },
    { 
        id: 'q14', 
        text: '14. كم مقدار الديازيبام الشرجي (تركيز 10 مجم/2 مل) الذي يجب إعطاؤه لطفل عمره 4 سنوات (15 كجم) إثناء التتشنجات؟', 
        type: 'mc', 
        options: [{ id: 'a', text: '0.5 مل' }, { id: 'b', text: '1.0 مل' }, { id: 'c', text: '1.5 مل' }, { id: 'd', text: '2.0 مل' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q15', 
        text: '15. بعد كم من الزمن يمكن إعطاء جرعة ثانية من الديازيبام الشرجي إذا استمرت التشنجات؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'دقيقتان' }, { id: 'b', text: '5 دقائق' }, { id: 'c', text: '10 دقائق' }, { id: 'd', text: '20 دقيقة' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q16', 
        text: '16. ما هي الخطوة الأولى في التعامل مع طفل فاقد للوعي دون تاريخ لإصابة أو كسور؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'إعطاء جلوكوز وريدي' }, { id: 'b', text: 'وضعه في وضعية الإفاقة' }, { id: 'c', text: 'إعطاء الأكسجين' }, { id: 'd', text: 'التعامل مع مجرى التنفس' }], 
        correctAnswer: 'd' 
    },
    { 
        id: 'q17', 
        text: '17. طفل عمره 8 أشهر ووزنه 6 كجم يعاني من جفاف شديد. كم مقدار السائل الوريدي الذي يجب إعطاؤه في الساعة الأولى؟', 
        type: 'mc', 
        options: [{ id: 'a', text: '60 مل' }, { id: 'b', text: '120 مل' }, { id: 'c', text: '180 مل' }, { id: 'd', text: '240 مل' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q18', 
        text: '18. إذا تعذر الوصول الوريدي، فكم مقدار محلول معالجة الجفاف عن طريق الفم (ORS) يجب إعطاؤه عبر الأنبوب الأنفي المعدي كل ساعة للجفاف الشديد؟', 
        type: 'mc', 
        options: [{ id: 'a', text: '10 مل/كجم/ساعة' }, { id: 'b', text: '20 مل/كجم/ساعة' }, { id: 'c', text: '30 مل/كجم/ساعة' }, { id: 'd', text: '40 مل/كجم/ساعة' }], 
        correctAnswer: 'b' 
    },
    { 
        id: 'q19', 
        text: '19. أي سائل يستخدم لعلاج الجفاف الشديد لدى الطفل المصاب بسوء تغذية حاد شديد؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'رينجر لاكتات' }, { id: 'b', text: 'محلول ملحي عادي' }, { id: 'c', text: 'ريسومال' }, { id: 'd', text: 'محلول جلوكوز 5%' }], 
        correctAnswer: 'c' 
    },
    { 
        id: 'q20', 
        text: '20. طفل عمره 3 سنوات (15 كجم) مصاب بجفاف شديد، تلقى 450 مل خلال 30 دقيقة. ما هي الخطوة التالية؟', 
        type: 'mc', 
        options: [{ id: 'a', text: 'إعطاء 450 مل أخرى خلال 2.5 ساعة' }, { id: 'b', text: 'إعطاء 1050 مل خلال 2.5 ساعة' }, { id: 'c', text: 'إعطاء 600 مل خلال 5 ساعات' }, { id: 'd', text: 'التحول إلى محلول معالجة الجفاف عن طريق الفم فقط' }], 
        correctAnswer: 'b' 
    }
];

export const PROGRAM_MANAGEMENT_TEST_QUESTIONS = [
    { id: 'q1', text: '1. ما هو الفرق الرئيسي بين المقاربات التقليدية (نهج الحالات المنفردة) واستراتيجية العلاج المتكامل لأمراض الطفولة؟', type: 'mc', options: [{ id: 'a', text: 'التركيز فقط على العرض الذي تشتكي منه الأم.' }, { id: 'b', text: 'التعامل مع الطفل ككيان عضوي واحد من خلال فحص شامل للعلامات السريرية للأمراض الأكثر فتكاً.' }, { id: 'c', text: 'الاعتماد على تدريب دورات متعددة ومشتتة.' }, { id: 'd', text: 'التركيز فقط على الجانب الوقائي وتجاهل العلاج.' }], correctAnswer: 'b' },
    { id: 'q2', text: '2. ما هي الفئة العمرية المستهدفة لخفض معدلات المرض والوفيات ضمن استراتيجية العلاج المتكامل؟', type: 'mc', options: [{ id: 'a', text: 'الأطفال تحت سن سنتين.' }, { id: 'b', text: 'الأطفال من 5 إلى 10 سنوات.' }, { id: 'c', text: 'الأطفال حديثي الولادة فقط.' }, { id: 'd', text: 'الأطفال تحت سن الخامسة.' }], correctAnswer: 'd' },
    { id: 'q3', text: '3. يغطي البروتوكول الوطني لمعالجة الأطفال في مؤسسات الرعاية الصحية الأساسية في السودان الأمراض الخمسة الأكثر شيوعاً. أي من الآتي ليس من ضمنها؟', type: 'mc', options: [{ id: 'a', text: 'الالتهاب الرئوي.' }, { id: 'b', text: 'الإسهال.' }, { id: 'c', text: 'الملاريا.' }, { id: 'd', text: 'التهاب الكبد الوبائي.' }], correctAnswer: 'd' },
    { id: 'q4', text: '4. ما هي المدة الزمنية المقررة لدورة "التدريب القياسي" (Standard Training Course) للكوادر المعالجة (أطباء، مساعدون طبيون، وممرضون معالجون)؟', type: 'mc', options: [{ id: 'a', text: '3 أيام.' }, { id: 'b', text: '4 أيام.' }, { id: 'c', text: '7 أيام.' }, { id: 'd', text: '11 يوماً.' }], correctAnswer: 'c' },
    { id: 'q5', text: '5. لضمان جودة التدريب في دورة المعالجة القياسية، ما هي النسبة المئوية الدنيا التي يجب تخصيصها للتدريب السريري العملي من إجمالي وقت الدورة؟', type: 'mc', options: [{ id: 'a', text: '10%.' }, { id: 'b', text: '20%.' }, { id: 'c', text: '30%.' }, { id: 'd', text: '50%.' }], correctAnswer: 'c' },
    { id: 'q6', text: '6. تم تصميم "التدريب في الأوضاع الإنسانية وحالات الطوارئ" لمدة 4 أيام، من هي الفئة المستهدفة حصرياً بهذا التدريب؟', type: 'mc', options: [{ id: 'a', text: 'المساعدون الطبيون.' }, { id: 'b', text: 'الممرضون.' }, { id: 'c', text: 'العاملون الصحيون المجتمعيون.' }, { id: 'd', text: 'الأطباء فقط.' }], correctAnswer: 'd' },
    { id: 'q7', text: '7. عند استلام الإمداد الدوائي في المرفق الصحي، ما هو الحد الأدنى لتاريخ الصلاحية المسموح به لقبول الدواء؟', type: 'mc', options: [{ id: 'a', text: '3 أشهر.' }, { id: 'b', text: '6 أشهر.' }, { id: 'c', text: '12 شهراً.' }, { id: 'd', text: '24 شهراً.' }], correctAnswer: 'b' },
    { id: 'q8', text: '8. كم عدد الزيارات الإشرافية التي يجب أن يتلقاها المرفق الصحي المستهدف ضمن برنامج الإرشاد السريري التدريبي الداعم (Clinical IMNCI Mentorship) شهرياً؟', type: 'mc', options: [{ id: 'a', text: 'زيارة واحدة شهرياً.' }, { id: 'b', text: 'زيارتان شهرياً.' }, { id: 'c', text: '4 زيارات شهرية (بمعدل زيارة أسبوعياً).' }, { id: 'd', text: 'زيارة واحدة كل 3 أشهر.' }], correctAnswer: 'c' },
    { id: 'q9', text: '9. من هي الفئة الوظيفية المسؤولة بشكل مباشر عن أخذ القياسات الجسمانية (الوزن، الطول، وحساب Z-scores) وتصنيف سوء التغذية داخل المرفق الصحي المتكامل؟', type: 'mc', options: [{ id: 'a', text: 'المُسجل (مسجل العيادة).' }, { id: 'b', text: 'فني التغذية.' }, { id: 'c', text: 'فني التحصين.' }, { id: 'd', text: 'كاتب البيانات (HMIS).' }], correctAnswer: 'b' },
    { id: 'q10', text: '10. عند الاعتماد على "نظام الاستهلاك الفعلي" في طلب الأدوية، ما هي النسبة المئوية التي تُضاف للكمية المستهلكة لتمثل توقع الاستهلاك الإضافي (مخزون الأمان)؟', type: 'mc', options: [{ id: 'a', text: '5%.' }, { id: 'b', text: '10%.' }, { id: 'c', text: '20%.' }, { id: 'd', text: '30%.' }], correctAnswer: 'd' },
    { id: 'q11', text: '11. ما هو الهدف العالمي الذي تسعى استراتيجية العلاج المتكامل لأمراض الطفولة (IMNCI) للمساهمة في تحقيقه بحلول عام عام 2030 فيما يخص وفيات الأطفال دون سن الخامسة؟', type: 'mc', options: [{ id: 'a', text: 'خفض معدل الوفيات إلى 50 حالة وفاة لكل 1000 ولادة حية.' }, { id: 'b', text: 'خفض معدل الوفيات إلى 25 حالة وفاة (أو أقل) لكل 1000 ولادة حية.' }, { id: 'c', text: 'خفض معدل الوفيات إلى 10 حالات وفاة لكل 1000 ولادة حية.' }, { id: 'd', text: 'الوصول بمعدل وفيات الأطفال إلى الصفر مطلقاً في جميع الدول.' }], correctAnswer: 'b' },
    { id: 'q12', text: '12. ما هو الدور الأساسي لمنسق صحة الطفل على مستوى المحلية في إنجاح برنامج الإرشاد السريري التدريبي الداعم (Clinical Mentorship)؟', type: 'mc', options: [{ id: 'a', text: 'وضع السياسات والمعايير الوطنية واعتماد قائمة المشرفين وتدريبهم مركزياً.' }, { id: 'b', text: 'التنسيق اللوجستي وجدولة زيارات المشرفين (4 زيارات للمركز)، وتوفير وسائل الحركة، وتذليل العقبات والاستجابة للتوصيات (مثل توفير الاستمارات وتنظيم تدفق المرضى).' }, { id: 'c', text: 'الإشراف الفني الشامل ومراقبة الأداء الميداني لجميع المحليات على مستوى الولاية.' }, { id: 'd', text: 'التفرغ التام للتعلم المباشر من المشرف وتنفيذ خطة العمل السريرية المتفق عليها داخل العيادة.' }], correctAnswer: 'b' }
];

// The operational guide for ETAT: a Program Management sub-course with a test of
// its own. The ids differ from the test above so a saved result says which of
// the two it answered.
export const ETAT_GUIDE_TEST_QUESTIONS = [
    { id: 'etat_og_q1', text: '1. بأي ترتيب يُعاين الأطفال في نظام الفرز؟', type: 'mc', options: [{ id: 'a', text: 'من يصل أولاً يُعاين أولاً' }, { id: 'b', text: 'حسب رقم الإيصال والملف' }, { id: 'c', text: 'حسب درجة الخطورة' }, { id: 'd', text: 'حسب علو صوت البكاء' }], correctAnswer: 'c' },
    { id: 'etat_og_q2', text: '2. وصل طفل يتشنج إلى المستشفى. متى يُستكمل تسجيله؟', type: 'mc', options: [{ id: 'a', text: 'بعد الفرز وبدء العلاج الطارئ' }, { id: 'b', text: 'قبل الفرز، حتى يُفتح له ملف' }, { id: 'c', text: 'بعد سداد الرسوم مباشرة' }, { id: 'd', text: 'بعد أن يجد موظف الشباك «الفكة»' }], correctAnswer: 'a' },
    { id: 'etat_og_q3', text: '3. أي قرار يختصر زمن أول علاج دون ميزانية جديدة؟', type: 'mc', options: [{ id: 'a', text: 'شراء جهاز تنفس صناعي لكل سرير' }, { id: 'b', text: 'انتظار تعيين كوادر جديدة' }, { id: 'c', text: 'تعليق لافتة كبيرة: «الصبر مفتاح الفرج»' }, { id: 'd', text: 'نقل نقطة الفرز إلى المدخل' }], correctAnswer: 'd' },
    { id: 'etat_og_q4', text: '4. أي العبارات الآتية مستهدف ذكي؟', type: 'mc', options: [{ id: 'a', text: '«تحسين الفرز بالمستشفى في أقرب وقت ممكن»' }, { id: 'b', text: '«فرز 95% من الأطفال بنهاية 2027 حسب السجل»' }, { id: 'c', text: '«تقوية الفرز مع كل الشركاء وبكل السبل المتاحة»' }, { id: 'd', text: '«أن نصبح أفضل مستشفى في المجرة»' }], correctAnswer: 'b' },
    { id: 'etat_og_q5', text: '5. من الشريك الاتحادي المعني بالإسعاف وتنسيق الإحالة؟', type: 'mc', options: [{ id: 'a', text: 'البرنامج القومي للتغذية' }, { id: 'b', text: 'إدارة المعلومات الصحية' }, { id: 'c', text: 'الوكالة القومية للطوارئ' }, { id: 'd', text: 'أقرب سائق ركشة متفرغ' }], correctAnswer: 'c' },
    { id: 'etat_og_q6', text: '6. ما هو التدريب التنويري على الفرز؟', type: 'mc', options: [{ id: 'a', text: 'يوم واحد لكل الكوادر على مهارات الفرز' }, { id: 'b', text: 'أربعة أيام للأطباء على مهارات المعالجة' }, { id: 'c', text: 'يومان للميسرين على الإرشاد السريري' }, { id: 'd', text: 'جلسة تصوير جماعي مع الشهادات' }], correctAnswer: 'a' },
    { id: 'etat_og_q7', text: '7. أي رقم يطمئنك على طفل يصل الساعة 2 صباحاً؟', type: 'mc', options: [{ id: 'a', text: 'عدد الشهادات المعلقة على جدار المكتب' }, { id: 'b', text: 'عدد الدورات التي نُفذت خلال العام' }, { id: 'c', text: 'نسبة المدرَّبين في مناوبة الصباح' }, { id: 'd', text: 'نسبة المناوبات التي بها كادر مدرَّب' }], correctAnswer: 'd' },
    { id: 'etat_og_q8', text: '8. متى تكون أول زيارة متابعة بعد الدورة القياسية؟', type: 'mc', options: [{ id: 'a', text: 'بعد عام كامل من نهاية الدورة' }, { id: 'b', text: 'خلال 4 أسابيع من نهاية الدورة' }, { id: 'c', text: 'بعد 6 أشهر من نهاية الدورة' }, { id: 'd', text: 'عندما يسأل عنا المانح' }], correctAnswer: 'b' },
    { id: 'etat_og_q9', text: '9. خلال كم من الوصول يجب أن يبدأ علاج الحالة الحمراء؟', type: 'mc', options: [{ id: 'a', text: '60 دقيقة' }, { id: 'b', text: '30 دقيقة' }, { id: 'c', text: '15 دقيقة' }, { id: 'd', text: 'بعد شاي الصباح' }], correctAnswer: 'c' },
    { id: 'etat_og_q10', text: '10. ما الهدف من مراجعة وفاة طفل خلال أول 24 ساعة؟', type: 'mc', options: [{ id: 'a', text: 'تحديد الكادر المخطئ ومعاقبته' }, { id: 'b', text: 'استكمال أوراق الملف قبل حفظه' }, { id: 'c', text: 'إثبات أن السبب هو المناوبة السابقة كالعادة' }, { id: 'd', text: 'إيجاد سبب قابل للتغيير وإجراء واحد' }], correctAnswer: 'd' },
    { id: 'etat_og_q11', text: '11. أين تُحفظ أدوية الجرعة الأولى للطوارئ؟', type: 'mc', options: [{ id: 'a', text: 'في عربة الطوارئ بقفل مرقم سهل الكسر' }, { id: 'b', text: 'في الصيدلية الرئيسية تحت إشراف الصيدلي' }, { id: 'c', text: 'في مخزن الولاية حتى يصل الطلب العاجل' }, { id: 'd', text: 'في درج مقفول، ومفتاحه مع زميل في إجازة' }], correctAnswer: 'a' },
    { id: 'etat_og_q12', text: '12. على أي أساس يُحسب عدد مكثفات الأكسجين؟', type: 'mc', options: [{ id: 'a', text: 'عدد الأطفال المترددين في الربع' }, { id: 'b', text: 'عدد أسرّة الإنعاش' }, { id: 'c', text: 'عدد سكان المحلية' }, { id: 'd', text: 'عدد المقابس الكهربائية الفاضية' }], correctAnswer: 'b' },
    { id: 'etat_og_q13', text: '13. الميزانية ناقصة. أي بند لا يجوز خفضه؟', type: 'mc', options: [{ id: 'a', text: 'الإقامة، بالتدريب داخل المستشفى' }, { id: 'b', text: 'الترحيل، بدمج الزيارات في يوم واحد' }, { id: 'c', text: 'المتابعة بعد التدريب' }, { id: 'd', text: 'عدد أصناف الحلوى في الاستراحة' }], correctAnswer: 'c' },
    { id: 'etat_og_q14', text: '14. هبط مؤشر العلاج خلال 15 دقيقة من 80% إلى 50%. ما أول خطوة؟', type: 'mc', options: [{ id: 'a', text: 'طلب دورة تدريبية جديدة فوراً' }, { id: 'b', text: 'توجيه إنذار لكل المناوبات' }, { id: 'c', text: 'تلوين العمود بالأخضر حتى يبدو أفضل' }, { id: 'd', text: 'تحديد أين ومتى ولماذا حدث الهبوط' }], correctAnswer: 'd' },
    { id: 'etat_og_q15', text: '15. وصل طفل بإحالة عاجلة من المركز الصحي. ماذا نفعل؟', type: 'mc', options: [{ id: 'a', text: 'ينتظر دوره مثل بقية الأطفال' }, { id: 'b', text: 'يُقدَّم فوراً ويُعاد فرزه' }, { id: 'c', text: 'يعود إلى المركز لاستكمال الختم' }, { id: 'd', text: 'نشكره على الزيارة ونرحب به غداً' }], correctAnswer: 'b' },
];

export const CPCM_TEST_QUESTIONS = [
    { id: 'q1', text: '1. كم من الزمن يجب ان يظل الطفل السليم ملتصقاً بأمه جلدا بجلد ؟', type: 'mc', options: [{ id: 'a', text: 'ساعة واحدة علي الأقل' }, { id: 'b', text: 'لأي فترة اذا كان ذلك لا يسبب ازعاجا أو ارهاقا للأم' }, { id: 'c', text: 'فقط الى حين ان تصبح درجة الحرارة طبيعية' }, { id: 'd', text: 'لمدة 24 ساعة على الأقل' }], correctAnswer: 'a' },
    { id: 'q2', text: '2. خلال الساعة الأولى بعد الولادة ما هي الفترات الزمنية اللازمة لمراقبة التنفس للطفل الوليد ؟', type: 'mc', options: [{ id: 'a', text: 'مرة واحدة خلال تلك الساعة' }, { id: 'b', text: 'كل 30 دقيقة' }, { id: 'c', text: 'كل 15 دقيقة' }, { id: 'd', text: 'كل 5 دقائق' }], correctAnswer: 'c' },
    { id: 'q3', text: '3. لماذا كان من الضروري أن تبدأ الرضاعة الطبيعية خلال الساعة الأولى بعد الولادة ؟', type: 'mc', options: [{ id: 'a', text: 'لأنها تتيح للطفل اتمام الرضاعة الطبيعية بنجاح.' }, { id: 'b', text: 'تقلل من بكاء الطفل' }, { id: 'c', text: 'تحافظ على بقاء الطفل يقظاً بعد الولادة' }, { id: 'd', text: 'تساعد الوليد علي التنفس بسهولة' }], correctAnswer: 'a' },
    { id: 'q4', text: '4. متي يجب اعطاء الطفل سوائل غير لبن الأم ؟', type: 'mc', options: [{ id: 'a', text: 'عندما لا يستطيع الطفل الرضاعة من الثدي في الساعة الأولي بعد الولادة' }, { id: 'b', text: 'عندما تعانى الأم من احتقان الثدى' }, { id: 'c', text: 'عندما يبكي الطفل بين الرضعات' }, { id: 'd', text: 'لا تعطي سوائل اطلاقا' }], correctAnswer: 'd' },
    { id: 'q5', text: '5. ما هی اولی علامات استعداد الطفل للرضاعة ؟', type: 'mc', options: [{ id: 'a', text: 'البكاء لفترة طويلة' }, { id: 'b', text: 'فتح الفم واللحس' }, { id: 'c', text: 'العيون مغلقة والكفان مفتوحتان' }, { id: 'd', text: 'تنفس سريع مع فم مفتوح' }], correctAnswer: 'b' },
    { id: 'q6', text: '6. ما هى سرعة تنفس الطفل الوليد السليم ؟', type: 'mc', options: [{ id: 'a', text: '65 / الدقيقة على الأقل' }, { id: 'b', text: 'أي سرعة طالما ليس هناك انسحاب في الصدر' }, { id: 'c', text: '40-60 / نفس في الدقيقة' }, { id: 'd', text: '25 / نفس في الدقيقة' }], correctAnswer: 'c' },
    { id: 'q7', text: '7. ما هي أهمية وزن كل الأطفال بعد الولادة بفترة وجيزة ؟', type: 'mc', options: [{ id: 'a', text: 'الوزن قد يحدد الأطفال الذين يحتاجون الي عناية خاصة' }, { id: 'b', text: 'الأم والعائلة غالبا يحتاجون معرفة وزن الطفل' }, { id: 'c', text: 'وزن الطفل يحدد زمن الرضاعة الطبيعية اللازم في كل رضعة' }, { id: 'd', text: 'يحدد الوزن الأطفال الذين سيحتاجون فيتامين ك' }], correctAnswer: 'a' },
    { id: 'q8', text: '8. في أي جزء من العين يجب وضع دواء لمنع عدوي العينين ؟', type: 'mc', options: [{ id: 'a', text: 'داخل الجفن العلوي' }, { id: 'b', text: 'داخل الجفن السفلى' }, { id: 'c', text: 'في ركن العين فقط' }, { id: 'd', text: 'في خارج الجفن' }], correctAnswer: 'b' },
    { id: 'q9', text: '9. ما هي درجة الحرارة الطبيعية لطفل سليم ؟', type: 'mc', options: [{ id: 'a', text: '36.5°C-37.5°C' }, { id: 'b', text: '34.0°C-35.5°C' }, { id: 'c', text: '35.5°C-36.5°C' }, { id: 'd', text: '37.5°C-38.5°C' }], correctAnswer: 'a' },
    { id: 'q10', text: '10. أي الأطفال يجب اعطاؤهم فايتامين ك ؟', type: 'mc', options: [{ id: 'a', text: 'الأطفال الذين يصابون بالنزيف فقط' }, { id: 'b', text: 'الأطفال الذين يكون وزنهم اكثر من 2500 جم فقط' }, { id: 'c', text: 'كل الأطفال' }, { id: 'd', text: 'الأطفال المرضى فقط' }], correctAnswer: 'c' },
    { id: 'q11', text: '11. كيف يمكن ابقاء الطفل دافئاً بعد الالتصاق جلد بجلد ؟', type: 'mc', options: [{ id: 'a', text: 'تحميم الطفل بماء دافيء' }, { id: 'b', text: 'لف الطفل فى فوطة او قطعة قماش نظيفة دافئة' }, { id: 'c', text: 'وضعه بجانب احجار دافئة' }, { id: 'd', text: 'تعريضه للشمس' }], correctAnswer: 'b' },
    { id: 'q12', text: '12. ما هو التوقيت المناسب لتحميم الطفل السليم بعد الولادة ؟', type: 'mc', options: [{ id: 'a', text: 'متى ما كانت حرارة الطفل طبيعية' }, { id: 'b', text: 'متى ما كان التنفس طبيعيا' }, { id: 'c', text: 'بعد 6 ساعات من الولادة على الأقل' }, { id: 'd', text: 'مباشرة بعد أول رضعة من الثدي' }], correctAnswer: 'c' },
    { id: 'q13', text: '13. من علامات التعلق الجيد بالثدى في الرضاعة', type: 'mc', options: [{ id: 'a', text: 'انف الطفل ضاغط على الثدى' }, { id: 'b', text: 'الطفل يعض ويجذب حلمة الثدي الي الأسفل' }, { id: 'c', text: 'طرف الثدي فقط في فم الطفل' }, { id: 'd', text: 'فم الطفل مفتوح واسعا فوق الثدى' }], correctAnswer: 'd' },
    { id: 'q14', text: '14. كيف تتصرف الأم التي تعاني من احتقان الثدى ؟', type: 'mc', options: [{ id: 'a', text: 'ترضع طفلها أكثر أو تفرغ او تشفط الثدي' }, { id: 'b', text: 'توقف الرضاعة من الثدي ليوم واحد' }, { id: 'c', text: 'تستعمل مضادات حيوية' }, { id: 'd', text: 'تمسح الثدى من مسحوق الأعشاب' }], correctAnswer: 'a' },
    { id: 'q15', text: '15. ولد طفل وزنه 2700 جم وتم وضعه مباشرة فوق صدر أمه جلدا بجلد . بعد 90 دقيقة كانت درجة حرارته 36 ماهي الخطوة التالية الواجب اتباعها ؟', type: 'mc', options: [{ id: 'a', text: 'اعطيه مضادات حيوية وقومي باحالته للعناية المتقدمة' }, { id: 'b', text: 'لا يحتاج لعناية خاصة لأن درجة حرارته طبيعية' }, { id: 'c', text: 'تدفئة الغرفة وسد منافذ التيارات الهوائية وابعاد الملابس المبتلة' }, { id: 'd', text: 'وضع أحجار دافئة بجانب الطفل' }], correctAnswer: 'c' },
    { id: 'q16', text: '16. يحتاج الأطفال الي التغذية بالحليب عن طريق الكوب عندما :', type: 'mc', options: [{ id: 'a', text: 'يعانون من الاستفراغ بعد كل رضعة' }, { id: 'b', text: 'لا يستيقظون من النوم حين يحل وقت الرضاعة' }, { id: 'c', text: 'يكون الابتلاع عندهم طبيعي ولكن قوة الرضاعة والامتصاص ضعيفة' }, { id: 'd', text: 'ليس لهم القدرة على الابتلاع' }], correctAnswer: 'c' },
    { id: 'q17', text: '17. الخطوة الصحيحة عند تغذية الطفل بواسطة الكوب هي:', type: 'mc', options: [{ id: 'a', text: 'ترك الطفل يلعق ( يلحس ) الحليب من الكوب' }, { id: 'b', text: 'سكب كميات قليلة من الحليب في فم الطفل' }, { id: 'c', text: 'وضع الطفل مسطحا على ظهره' }, { id: 'd', text: 'سكب الحليب بانسياب في فم الطفل' }], correctAnswer: 'a' },
    { id: 'q18', text: '18. من صفات التشنجات عند الوليد أنها :', type: 'mc', options: [{ id: 'a', text: 'تحدث فقط في الساقين' }, { id: 'b', text: 'لا يمكن ايقافها بتثبيت اليدين والساقين' }, { id: 'c', text: 'تحدث کرد فعل لضجة عالية' }, { id: 'd', text: 'تحدث فقط عندما يكون الطفل مستيقظا' }], correctAnswer: 'b' },
    { id: 'q19', text: '19. متي يجب معالجة الطفل بالمضادات الحيوية ؟', type: 'mc', options: [{ id: 'a', text: 'اذا كان الوزن عند الولادة أقل من 2000 جم' }, { id: 'b', text: 'عند وجود علامة خطورة' }, { id: 'c', text: 'اذا كان الطفل يصرخ باستمرار' }, { id: 'd', text: 'اذا كان الطفل يبدو في حالة الم' }], correctAnswer: 'b' },
    { id: 'q20', text: '20. متى يجب اعطاء الجرعة الأولي من المضاد الحيوى ؟', type: 'mc', options: [{ id: 'a', text: 'بعد الاحالة للعناية المتقدمة' }, { id: 'b', text: 'في أقرب وقت ممكن بعد التعرف على علامة خطورة' }, { id: 'c', text: 'بعد الاتصال بكل أفراد العائلة' }, { id: 'd', text: 'في الوقت الذي يناسب مقدم الخدمة الصحية' }], correctAnswer: 'b' },
    { id: 'q21', text: '21. بعد انقضاء اليوم الأول بعد الولادة يعتبر اليرقان شديدا عندما يغطى من الجسم', type: 'mc', options: [{ id: 'a', text: 'الظهر والبطن' }, { id: 'b', text: 'بياض العين' }, { id: 'c', text: 'الساقين والذراعين' }, { id: 'd', text: 'باطن الكفين والقدمين' }], correctAnswer: 'd' },
    { id: 'q22', text: '22. كم مرة تعتصر الأم الحليب لطفلها الذي لا يستطيع الرضاعة من ثديها ؟', type: 'mc', options: [{ id: 'a', text: 'متى ما اراد الرضاعة ( 12 مرة 24 ساعة )' }, { id: 'b', text: '3 مرات خلال النهار فقط' }, { id: 'c', text: 'مرة واحدة صباحا ومرة قبل النوم' }, { id: 'd', text: '4 مرات كل ساعة' }], correctAnswer: 'a' },
    { id: 'q23', text: '23. طفل وزنه 3000 جم لم يستطع الرضاعة والبلع خلال ال 6 ساعات الأولى بعد الولادة كيف تصنفين هذا الطفل وما الواجب عمله ؟', type: 'mc', options: [{ id: 'a', text: 'الطفل طبيعي ، ويجب تشجيع الرضاعة الطبيعية' }, { id: 'b', text: 'الطفل عنده علامة خطورة ويحتاج الى عناية متقدمة' }, { id: 'c', text: 'الطفل عنده مشكلة تغذية ويحتاج الي تغذية بواسطة الكوب' }, { id: 'd', text: 'الطفل على الأرجح سيموت ، ويجب التوقف عن تقديم أي رعاية اضافية' }], correctAnswer: 'b' },
    { id: 'q24', text: '24. أي هذه العلامات تدل على أن الطفل يتلقى رضاعة كافية من الثدى ؟', type: 'mc', options: [{ id: 'a', text: 'الطفل يصرخ خلال ساعة بعد كل رضعة' }, { id: 'b', text: 'الرضاعة بقوة بحيث تسبب ألما في حلمة الثدى مع كل رضعة' }, { id: 'c', text: 'الطفل يظل صاحياً ونشطاً عقب كل رضعة' }, { id: 'd', text: 'الرضاعة 8 - 10 مرات يوميا' }], correctAnswer: 'c' },
    { id: 'q25', text: '25. طفل وليد وزنه 1800 جم يحتاج العلاج بالمضاد الحيوي ما هي الجرعة اللازمة من الامبسلين (200 ملج مل ) التي يجب اعطاؤها ؟', type: 'mc', options: [{ id: 'a', text: '0.6 مل' }, { id: 'b', text: '0.5 مل' }, { id: 'c', text: '1.0 مل' }, { id: 'd', text: '0.35 مل' }], correctAnswer: 'a' },
    { id: 'q26', text: '26. في الدقيقة الاولي بعد الولادة يتوجب عليك :', type: 'mc', options: [{ id: 'a', text: 'تحميم الطفل.' }, { id: 'b', text: 'مساعدة الوليد على التنفس.' }, { id: 'c', text: 'ارضاع الطفل.' }, { id: 'd', text: 'عدم لمس الطفل' }], correctAnswer: 'b' },
    { id: 'q27', text: '27. في التحضير للولادة :', type: 'mc', options: [{ id: 'a', text: 'قومي باختيار مساعدة ومراجعة خطة الطواري .' }, { id: 'b', text: 'اطلبي من كل الحضور عدا الام مقادرة المكان.' }, { id: 'c', text: 'حضري المعدات عند الحاجة فقط .' }, { id: 'd', text: 'لا تحتاجين لمساعدة.' }], correctAnswer: 'a' },
    { id: 'q28', text: '28. في تحضير المكان :', type: 'mc', options: [{ id: 'a', text: 'افتحي كل الابواب والشبايك لادخال هواء نقي .' }, { id: 'b', text: 'ليس هنالك حاجة للمكان النظيف للوليد .' }, { id: 'c', text: 'تاكدي ان المكان نظيف ودافئ والاضاءة كافية .' }, { id: 'd', text: 'حافظي علي درجة برودة الغرفة .' }], correctAnswer: 'c' },
    { id: 'q29', text: '29. اي من الاطفال يحتاج لرعاية عادية بعد الولادة ؟', type: 'mc', options: [{ id: 'a', text: 'طفل لا يتنفس .' }, { id: 'b', text: 'طفل يشهق.' }, { id: 'c', text: 'طفل يصرخ ويتنفس جيدا' }, { id: 'd', text: 'طفل مرتخي العضلات .' }], correctAnswer: 'c' },
    { id: 'q30', text: '30. الرعاية العادية الروتينية لطفل سليم عند الولادة تشمل :', type: 'mc', options: [{ id: 'a', text: 'التجفيف وإزالة الفوطة المبتلة وتحميم الطفل.' }, { id: 'b', text: 'التجفيف وإزالة الفوطة المبتلة ووضع الطفل جلد بجلد .' }, { id: 'c', text: 'تحميم الطفل والباسة ملابس جديدة' }, { id: 'd', text: 'تجفيف ولف الطفل بالقطعة المبتلة' }], correctAnswer: 'b' },
    { id: 'q31', text: '31. متي يجب شبك او ربط وقطع الحبل السري اثناء الرعاية العادية ؟', type: 'mc', options: [{ id: 'a', text: 'بعد خروج المشيمة' }, { id: 'b', text: 'بعد الولادة ب 1-3 دقائق .' }, { id: 'c', text: 'مباشرة بعد الولادة' }, { id: 'd', text: 'قبل ان يصرخ الطفل .' }], correctAnswer: 'b' },
    { id: 'q32', text: '32. طفل صامت ، مرتخي ولم يتنفس بعد الولادة ما الواجب عمله ؟', type: 'mc', options: [{ id: 'a', text: 'تجفيف الطفل جيدا .' }, { id: 'b', text: 'هز الطفل.' }, { id: 'c', text: 'صب الماء البارد على الوجه .' }, { id: 'd', text: 'حمل الطفل من قدميه مقلوبا .' }], correctAnswer: 'a' },
    { id: 'q33', text: '33. ولد طفل وكان السائل الامنوسي ملوث بالعقي, ما الواجب عمله ؟', type: 'mc', options: [{ id: 'a', text: 'حفزي الطفل ثم نظف مجري الهواء .' }, { id: 'b', text: 'العقى لا يمكن استنشاقه داخل الرئتين .' }, { id: 'c', text: 'نظفي مجري الهواء بعد تجفيف الطفل' }, { id: 'd', text: 'نظفي مجري الهواء قبل تجفيف الطفل .' }], correctAnswer: 'd' },
    { id: 'q34', text: '34. ماذا يجب ان تفعلي في الدقيقة الذهبية ؟', type: 'mc', options: [{ id: 'a', text: 'تحميم الطفل' }, { id: 'b', text: 'احراج المشيمة' }, { id: 'c', text: 'تقييم ضربات القلب' }, { id: 'd', text: 'مساعدة الوليد على التنفس اذا لزم .' }], correctAnswer: 'd' },
    { id: 'q35', text: '35. مولود صامت ومرتخي ولا يصرخ ولا يستجيبق لخطوات تحفيز التنفس ما الواجب عمله ؟', type: 'mc', options: [{ id: 'a', text: 'اصفع الطفل علي ظهره .' }, { id: 'b', text: 'احمل الطفل من قدميه مقلوبا.' }, { id: 'c', text: 'اضغط على ضلوع الطفل .' }, { id: 'd', text: 'ابدأ التهوية .' }], correctAnswer: 'd' },
    { id: 'q36', text: '36. أي الجمل الاتية صحيحة فيما يختص التهوية بواسطة الكيس والقناع ؟', type: 'mc', options: [{ id: 'a', text: 'يجب ان يغطي القناع العينين .' }, { id: 'b', text: 'يجب ان يتسرب الهواء بين القناع والوجه .' }, { id: 'c', text: 'اضغطي الكيس لينتج حركة صدر هادئة .' }, { id: 'd', text: 'اضغطي الكيس ليعطي 80-100 نفسا / الدقيقة .' }], correctAnswer: 'c' },
    { id: 'q37', text: '37. اي العلامات التالية يتوجب مراقبتها في الطفل اثناء الساعاتن الأولي بعد الولادة ؟', type: 'mc', options: [{ id: 'a', text: 'الطول' }, { id: 'b', text: 'التنفس' }, { id: 'c', text: 'الابتسام' }, { id: 'd', text: 'معدل اخراج البول .' }], correctAnswer: 'b' },
    { id: 'q38', text: '38. طفل وليد لم يتحرك صدره بعد تطبيق التهوية بالكيس والقناع . ما الواجب عمله ؟', type: 'mc', options: [{ id: 'a', text: 'ايقاف التهوية .' }, { id: 'b', text: 'اعادة احكام القناع واغلاقه .' }, { id: 'c', text: 'صفع الطفل غلي ظهره .' }, { id: 'd', text: 'اعطاء الطفل العقاقير الطبية.' }], correctAnswer: 'b' },
    { id: 'q39', text: '39. يمكن ايقاف عملية التهوية اذا :', type: 'mc', options: [{ id: 'a', text: 'كان لون الطفل ازرق ومرتخي .' }, { id: 'b', text: 'كانت ضربات قلب الطفل 80 نبضة / الدقيقة .' }, { id: 'c', text: 'كانت ضربات قلب الطفل 120 نبضة / الدقيقة والصدر لا يتحرك .' }, { id: 'd', text: 'كانت ضربات قلب الطفل 120 نبضة / الدقيقة والطفل يتنفس ويصرخ.' }], correctAnswer: 'd' },
    { id: 'q40', text: '40. ماذا تفعلين لتوفير الدفء للوليد ؟', type: 'mc', options: [{ id: 'a', text: 'فتح كل النوافز لتجديد دخول الهواء الدافئ.' }, { id: 'b', text: 'تحميم الطفل بعد الولادة .' }, { id: 'c', text: 'وضع زجاجات الماء الساخن لتلاصق بشرة الوليد .' }, { id: 'd', text: 'وضع الطفل جلد ابجلد مع الام .' }], correctAnswer: 'd' },
    { id: 'q41', text: '41. ماذا تفعلين لابقاء الوليد نظيفا ؟', type: 'mc', options: [{ id: 'a', text: 'اغسلي يديك قبل ان تلمسي الطفل وساعدي الام على غسل يديها قبل الرضاعة .' }, { id: 'b', text: 'اعدي استعمال جهاز الشفاط قبل النظافة .' }, { id: 'c', text: 'ابقي على الحبل السري مغطي باحكام ؟' }, { id: 'd', text: 'لا تلمسي الطفل' }], correctAnswer: 'a' },
    { id: 'q42', text: '42. معدل نبض الطفل الوليد ؟', type: 'mc', options: [{ id: 'a', text: 'اسرع من نبضك.' }, { id: 'b', text: 'ابطأ من نبضك .' }, { id: 'c', text: 'مساوي لنبضك' }], correctAnswer: 'a' }
];

const initializeAnswers = (questions) => {
    const initialAnswers = {};
    questions.forEach(q => {
        if (q.type === 'open') {
            initialAnswers[q.id] = Array(q.lines).fill(''); 
        } else {
            initialAnswers[q.id] = ''; 
        }
    });
    return initialAnswers;
};

const initializeManualScores = (questions, existingScores = {}) => {
    const scores = {};
    questions.forEach(q => {
        if (q.type === 'open') {
            if (existingScores[q.id] && Array.isArray(existingScores[q.id])) {
                 scores[q.id] = existingScores[q.id];
            } else {
                 scores[q.id] = Array(q.lines).fill(0);
            }
        }
    });
    return scores;
};

const getQueryParam = (param) => {
    if (typeof window === 'undefined' || !window.location) return null;
    const { search, hash } = window.location;
    if (search) {
        const value = new URLSearchParams(search).get(param);
        if (value) return value;
    }
    // Hash-based routes keep the query string inside the hash: /#/public/test/course/ID?type=pre
    const hashQueryIndex = hash ? hash.indexOf('?') : -1;
    if (hashQueryIndex > -1) {
        const value = new URLSearchParams(hash.slice(hashQueryIndex + 1)).get(param);
        if (value) return value;
    }
    return null;
};

// Accepts 'pre', 'Pre', 'pre-test', 'PRE_TEST', 'post', ... and returns 'pre-test' / 'post-test' (or '' if unknown).
const normalizeTestTypeValue = (type) => {
    if (!type || typeof type !== 'string') return '';
    const value = type.trim().toLowerCase();
    if (value.startsWith('pre')) return 'pre-test';
    if (value.startsWith('post')) return 'post-test';
    return '';
};

// --- EmONC multi-module tests ------------------------------------------------
// EmONC has TWO different tests that share questions 1-12:
//   * Emergency Newborn Care  -> EENC + neonatal questions
//   * Emergency Maternal Care -> EENC + maternal (obstetric) questions
// A participant sits both, so results must be stored and looked up PER MODULE.
// Before this, results were keyed only by participantId + testType, so once the
// Newborn pre-test existed, the Maternal part was treated as "already solved".
// The EENC-only courses share one test, so they share one module rather than
// having three that differ only in the name on the certificate. Which kind of
// EENC course it was is still on the participant's own sub-course.
export const EENC_ONLY_MODULE = 'EENC';

const EMONC_TEST_MODULES_FULL = ['Emergency Newborn Care', 'Emergency Maternal Care'];

/**
 * Is this whole course an EENC course?
 *
 * Asked of the course rather than of each participant, because a report for an
 * EENC course should have no maternal or newborn part in it anywhere — not
 * even for somebody who, through the old test, happens to have a solved
 * newborn record sitting in the database. Those answers were given to
 * questions the course never covered, and putting them in the report invites
 * exactly the reading that a 0/15 was a failure.
 *
 * @param {object} course
 * @param {object[]} participants  used only when the course record itself does
 *                                 not say, which older courses do not
 */
export const isEencOnlyCourse = (course, participants = []) => {
    if (!course) return false;
    if (course.course_type === 'EENC') return true;
    if (!isEmoncCourseType(course.course_type)) return false;
    if (isEencOnlySubCourse(course.imci_sub_type)) return true;

    // What the course TEACHES, taken from its group assignments. This is the
    // authoritative answer and it is asked on its own: a participant's
    // imci_sub_type is registration data, filled in by whoever entered them,
    // and it is routinely wrong. Weighing the two together meant one
    // participant mistakenly registered as Emergency Newborn Care outvoted
    // three groups that all plainly said EENC Orientation.
    const taught = (course.facilitatorAssignments || [])
        .map((a) => a.imci_sub_type)
        .filter(Boolean);
    if (taught.length > 0) return taught.every((n) => isEencOnlySubCourse(n));

    // No groups assigned yet. Then how the participants were registered is the
    // only thing left to go on.
    const registered = (participants || []).map((p) => p.imci_sub_type).filter(Boolean);
    return registered.length > 0 && registered.every((n) => isEencOnlySubCourse(n));
};

/** Is this sub-course EENC and nothing else? (what it works as, not its wording) */
export const isEencOnlySubCourse = (name) => isEencKind(name);

export const EMONC_TEST_MODULES = [...EMONC_TEST_MODULES_FULL, EENC_ONLY_MODULE];
const EMONC_DEFAULT_MODULE = EMONC_TEST_MODULES_FULL[0];
const SSNB_TEST_MODULES = ['Portable warmer training', 'CPAP training', 'Kangaroo mother Care', 'Sepsis surveillance and management'];

export const MODULE_SHORT_LABELS = {
    'Emergency Newborn Care': 'Newborn',
    'Emergency Maternal Care': 'Maternal / Obstetric',
    [EENC_ONLY_MODULE]: 'EENC only',
};

const isEmoncCourseType = (courseType) => courseType === 'EmONC' || courseType === 'EENC';
const isSsnbCourseType = (courseType) => courseType === 'Small & Sick Newborn' || courseType === 'SSNC';

const getSelectableModules = (courseType) => {
    if (isEmoncCourseType(courseType)) return EMONC_TEST_MODULES;
    if (isSsnbCourseType(courseType)) return SSNB_TEST_MODULES;
    return [];
};

// Modules whose results are stored separately (one pre + one post per module).
const getSeparatelyStoredModules = (courseType) => (isEmoncCourseType(courseType) ? EMONC_TEST_MODULES : []);

// Newborn keeps the plain 'pre-test' / 'post-test' type so existing records stay valid.
const MODULE_TEST_TYPE_SUFFIX = {
    'Emergency Maternal Care': 'maternal',
    [EENC_ONLY_MODULE]: 'eenc',
};

// Small & Sick Newborn: each module (warmer, CPAP, KMC, sepsis) has its own pre and post slot.
// Portable warmer keeps the plain 'pre-test' / 'post-test' type, so records saved before stay valid.
const SSNB_TEST_TYPE_SUFFIX = {
    'CPAP training': 'cpap',
    'Kangaroo mother Care': 'kmc',
    'Sepsis surveillance and management': 'sepsis',
};

export const getStoredTestType = (baseType, module) => {
    const suffix = module ? (MODULE_TEST_TYPE_SUFFIX[module] || SSNB_TEST_TYPE_SUFFIX[module]) : null;
    return suffix ? `${baseType}-${suffix}` : baseType;
};

export const getBaseTestType = (storedType = '') => {
    if (typeof storedType !== 'string') return storedType;
    if (storedType.startsWith('pre-test')) return 'pre-test';
    if (storedType.startsWith('post-test')) return 'post-test';
    return storedType;
};

export const getTestRecordModule = (test, courseType) => {
    if (!test || !isEmoncCourseType(courseType)) return null;
    if (test.module && EMONC_TEST_MODULES.includes(test.module)) return test.module;
    if (typeof test.testType === 'string' && test.testType.endsWith('-maternal')) return 'Emergency Maternal Care';
    if (typeof test.testType === 'string' && test.testType.endsWith('-eenc')) return EENC_ONLY_MODULE;
    // Older records have no module field: infer it from the question set that was answered.
    const answeredIds = Object.keys(test.answers || {});
    if (answeredIds.some(id => id.startsWith('mat_'))) return 'Emergency Maternal Care';
    return EMONC_DEFAULT_MODULE;
};

// Module an SSNB result belongs to. Older records have no module field: the slot and the
// question ids say which test was answered, and plain sepsis-free records are the warmer test.
export const getSsnbRecordModule = (test) => {
    if (!test) return null;
    if (SSNB_TEST_MODULES.includes(test.module)) return test.module;
    const slot = typeof test.testType === 'string' ? test.testType.replace(/^(pre|post)-test-?/, '') : '';
    const bySuffix = Object.keys(SSNB_TEST_TYPE_SUFFIX).find(m => SSNB_TEST_TYPE_SUFFIX[m] === slot);
    if (bySuffix) return bySuffix;
    const ids = Object.keys(test.answers || {});
    if (ids.some(id => id.startsWith('sep_'))) return 'Sepsis surveillance and management';
    if (ids.some(id => id.startsWith('cpap_'))) return 'CPAP training';
    return 'Portable warmer training';
};

export const findParticipantTest = (tests, participantId, baseType, module, courseType) => {
    if (!participantId || !Array.isArray(tests)) return null;
    return tests.find(t =>
        t.isDeleted !== true && t.isDeleted !== 'true' &&
        t.participantId === participantId &&
        getBaseTestType(t.testType) === baseType &&
        (!module || (isSsnbCourseType(courseType) ? getSsnbRecordModule(t) : getTestRecordModule(t, courseType)) === module)
    ) || null;
};

// Each EmONC participant is in ONE module: the sub-course of their group
// (Emergency Newborn Care or Emergency Maternal Care). Both modules have Part 1 EENC + Part 2.
const emoncModuleOf = (name) => {
    if (isEencOnlySubCourse(name)) return EENC_ONLY_MODULE;
    const module = testModuleOf(name, 'EmONC');
    return EMONC_TEST_MODULES.includes(module) ? module : null;
};

export const getParticipantAssignedModule = (participant, course) => {
    if (!participant) return null;
    // 1. The participant's own sub-course always wins.
    const own = emoncModuleOf(participant.imci_sub_type);
    if (own) return own;
    // 2. Their group, but ONLY if the whole group teaches one module. A group whose facilitators
    //    cover both Newborn and Maternal says nothing about which test this participant takes,
    //    so it must not be used (that is what put everyone in the Newborn table).
    const groupModules = [...new Set((course?.facilitatorAssignments || [])
        .filter(a => a.group === participant.group)
        .map(a => emoncModuleOf(a.imci_sub_type))
        .filter(Boolean))];
    return groupModules.length === 1 ? groupModules[0] : null;
};

// The sub-course to record for someone taking this module: the one their group is
// taught, whatever it is called, else the module's own name.
export const subCourseNameForModule = (course, group, module) => (course?.facilitatorAssignments || [])
    .find(a => a?.group === group && a.imci_sub_type && emoncModuleOf(a.imci_sub_type) === module)?.imci_sub_type || module;

// Module used for this participant's tests: their group's module, otherwise the module of
// the test they already took. null = not known yet.
export const getParticipantTestModule = (participant, course, tests) => {
    const assigned = getParticipantAssignedModule(participant, course);
    if (assigned) return assigned;
    if (!participant || !Array.isArray(tests)) return null;
    const taken = [...new Set(tests
        .filter(t => t.participantId === participant.id && t.isDeleted !== true && t.isDeleted !== 'true')
        .map(t => getTestRecordModule(t, course?.course_type))
        .filter(Boolean))];
    return taken.length === 1 ? taken[0] : null;
};

// On-screen labels (translated). The stored values and MODULE_SHORT_LABELS stay in English.
const moduleShortLabel = (module, t) => {
    if (module === 'Emergency Newborn Care') return t('course_tests.tests.modules.newborn_short', 'Newborn');
    if (module === 'Emergency Maternal Care') return t('course_tests.tests.modules.maternal_short', 'Maternal / Obstetric');
    if (module === EENC_ONLY_MODULE) return t('course_tests.tests.modules.eenc_only', 'EENC only');
    return module;
};

const moduleFullLabel = (module, t) => {
    if (module === 'Emergency Newborn Care') return t('course_tests.tests.modules.newborn_full', 'Emergency Newborn Care');
    if (module === 'Emergency Maternal Care') return t('course_tests.tests.modules.maternal_full', 'Emergency Maternal Care (Obstetric)');
    return module;
};

const ssnbModuleLabel = (module, t) => ({
    'Portable warmer training': t('course_tests.tests.ssnb.warmer', 'Portable warmer training'),
    'CPAP training': t('course_tests.tests.ssnb.cpap', 'CPAP training'),
    'Kangaroo mother Care': t('course_tests.tests.ssnb.kmc', 'Kangaroo mother Care'),
    'Sepsis surveillance and management': t('course_tests.tests.ssnb.sepsis', 'Sepsis surveillance and management'),
})[module] || module;

const testTypeLabel = (base, t) => (
    base === 'pre-test' ? t('course_tests.tests.pre_test', 'Pre-Test') : base === 'post-test' ? t('course_tests.tests.post_test', 'Post-Test') : (base || '')
);

const formatTestLabel = (storedOrBaseType, module, t) => {
    const typeLabel = testTypeLabel(getBaseTestType(storedOrBaseType), t);
    return module ? `${typeLabel} - ${moduleShortLabel(module, t)}` : typeLabel;
};

const sectionTitleLabel = (sec, t) => {
    if (sec.key === 'eenc') return t('course_tests.tests.sections.eenc', 'Early Essential Newborn Care (EENC)');
    if (sec.key === 'newborn') return moduleFullLabel('Emergency Newborn Care', t);
    if (sec.key === 'maternal') return moduleFullLabel('Emergency Maternal Care', t);
    return sec.title;
};

const sectionShortLabel = (sec, t) => {
    if (sec.key === 'newborn') return moduleShortLabel('Emergency Newborn Care', t);
    if (sec.key === 'maternal') return moduleShortLabel('Emergency Maternal Care', t);
    return sec.shortTitle;
};

// --- EmONC test parts --------------------------------------------------------
// Both EmONC modules = Part 1 (EENC, shared) + Part 2 (module-specific).
// Full class strings are kept here (not built dynamically) so Tailwind keeps them.
const SECTION_THEMES = {
    eenc: {
        wrapper: 'border-emerald-400', header: 'bg-emerald-600', body: 'bg-emerald-50/40',
        chip: 'bg-emerald-50 border-emerald-300 text-emerald-800', divider: 'border-emerald-300 text-emerald-700'
    },
    newborn: {
        wrapper: 'border-sky-400', header: 'bg-sky-600', body: 'bg-sky-50/40',
        chip: 'bg-sky-50 border-sky-300 text-sky-800', divider: 'border-sky-300 text-sky-700'
    },
    maternal: {
        wrapper: 'border-rose-400', header: 'bg-rose-600', body: 'bg-rose-50/40',
        chip: 'bg-rose-50 border-rose-300 text-rose-800', divider: 'border-rose-300 text-rose-700'
    },
    default: {
        wrapper: 'border-gray-300', header: 'bg-gray-600', body: 'bg-gray-50',
        chip: 'bg-gray-50 border-gray-300 text-gray-800', divider: 'border-gray-300 text-gray-600'
    }
};

const getSectionTheme = (key) => SECTION_THEMES[key] || SECTION_THEMES.default;

// Question numbers come from the question text ("13. ..."), so they stay the same
// whichever order the parts are shown in.
const getQuestionNumberRange = (questions, fallbackFrom) => {
    const numbers = questions
        .map(q => parseInt(String(q.text || '').trim(), 10))
        .filter(n => !isNaN(n));
    if (numbers.length === 0) return { from: fallbackFrom, to: fallbackFrom + questions.length - 1 };
    return { from: Math.min(...numbers), to: Math.max(...numbers) };
};

// The module's own questions are numbered on from the EENC ones.
const emoncModuleQuestions = (isMaternal, eencCount) => (isMaternal
    ? questionSet('test_EMONC_MATERNAL', EMONC_MATERNAL_QUESTIONS, eencCount + 1)
    : questionSet('test_EMONC_NEWBORN', EMONC_NEONATAL_QUESTIONS, eencCount + 1));

// Part 1 is the module's own subject (Obstetric or Newborn emergency care);
// Part 2 is EENC, which both modules share and which is answered last.
export const getTestSections = (courseType, emoncSubCourse) => {
    if (!isEmoncCourseType(courseType)) return null;

    const eenc = questionSet('test_EENC', EENC_TEST_QUESTIONS);
    const eencSection = {
        key: 'eenc',
        title: 'Early Essential Newborn Care (EENC)',
        shortTitle: 'EENC',
        questions: eenc.visible,
        allQuestions: eenc.all,
        ...getQuestionNumberRange(eenc.visible, 1)
    };

    // An EENC-only course has no second part. Returning a single section keeps
    // the per-part score cards honest: a breakdown that showed "Part 2:
    // Newborn 0/18" for somebody who was never asked those questions is worse
    // than showing no breakdown at all.
    if (emoncSubCourse === EENC_ONLY_MODULE || isEencOnlySubCourse(emoncSubCourse)) {
        return [{ ...eencSection, part: 1 }];
    }

    const isMaternal = emoncSubCourse === 'Emergency Maternal Care';
    const module = emoncModuleQuestions(isMaternal, eenc.visible.length);
    return [
        {
            key: isMaternal ? 'maternal' : 'newborn',
            part: 1,
            title: isMaternal ? 'Emergency Maternal Care (Obstetric)' : 'Emergency Newborn Care',
            shortTitle: isMaternal ? 'Maternal / Obstetric' : 'Newborn',
            questions: module.visible,
            allQuestions: module.all,
            ...getQuestionNumberRange(module.visible, eenc.visible.length + 1)
        },
        { ...eencSection, part: 2 }
    ];
};

// Stored results keep their own part order, so line them up with the sections by key
// instead of by position (older records have EENC first).
export const alignSectionScores = (sections, storedSectionScores) => {
    if (!Array.isArray(sections) || !Array.isArray(storedSectionScores)) return null;
    const byKey = new Map(storedSectionScores.map(sec => [sec.key, sec]));
    const aligned = sections.map(section => {
        const stored = byKey.get(section.key);
        return stored ? { ...stored, part: section.part, title: section.title, shortTitle: section.shortTitle } : null;
    });
    return aligned.every(Boolean) ? aligned : null;
};

export const computeSectionScores = (sections, answers = {}, manualScores = {}) => {
    if (!Array.isArray(sections)) return null;
    return sections.map(section => {
        let score = 0;
        let total = 0;
        (section.allQuestions || section.questions).filter(q => askedIn(q, answers)).forEach(q => {
            if (q.type === 'mc') {
                total += 1;
                if (answers?.[q.id] === q.correctAnswer) score += 1;
            } else if (q.type === 'open') {
                total += q.lines || 0;
                const lineScores = manualScores?.[q.id];
                if (Array.isArray(lineScores)) score += lineScores.reduce((acc, cur) => acc + (parseFloat(cur) || 0), 0);
            }
        });
        return {
            key: section.key,
            part: section.part,
            title: section.title,
            shortTitle: section.shortTitle,
            score,
            total,
            percentage: total > 0 ? (score / total) * 100 : 0
        };
    });
};

// --- correcting results recorded before EENC-only had its own test -----------
//
// Until this was fixed, an EENC Orientation / TOT / Mentorship participant was
// given EENC + neonatal questions, and scored out of the lot. Their EENC
// answers are real and were really given; the neonatal ones were asked in
// error and should never have counted against them.
//
// So the correction re-scores the record over the EENC questions ONLY, using
// the answers already stored, and files it in the EENC slot. It does not
// invent anything: no answer is changed, and a question they were never asked
// is simply no longer counted.
//
// The original figures are kept on the record (`correctedFrom`) because this
// is scored assessment data and somebody will ask what it said before.

/** The EENC questions, scored from answers that were given for a longer test. */
export function scoreEencOnly(answers = {}, manualScores = {}) {
    let score = 0;
    let total = 0;
    questionSet('test_EENC', EENC_TEST_QUESTIONS).all.filter((q) => askedIn(q, answers)).forEach((q) => {
        if (q.type === 'mc') {
            total += 1;
            if (answers?.[q.id] === q.correctAnswer) score += 1;
        } else if (q.type === 'open') {
            total += q.lines || 0;
            const lines = manualScores?.[q.id];
            if (Array.isArray(lines)) score += lines.reduce((acc, cur) => acc + (parseFloat(cur) || 0), 0);
        }
    });
    return { score, total, percentage: total > 0 ? (score / total) * 100 : 0 };
}

/**
 * Does this record need correcting, and what would it become?
 *
 * @returns {null|{before, after, patch}} null when the record is already right,
 *          so running the correction twice changes nothing the second time.
 */
export function reviseEencOnlyTest(test, participant) {
    if (!test || test.isDeleted === true || test.isDeleted === 'true') return null;
    if (!isEmoncCourseType(test.courseType)) return null;

    // Only the people who sat an EENC-only course.
    if (!isEencOnlySubCourse(participant?.imci_sub_type)) return null;

    // Already in the EENC slot: nothing to do.
    const base = getBaseTestType(test.testType);
    if (test.testType !== base && String(test.testType).endsWith('-eenc')) return null;
    if (test.module === EENC_ONLY_MODULE) return null;

    const rescored = scoreEencOnly(test.answers, test.manualScores);
    const sections = getTestSections(test.courseType, EENC_ONLY_MODULE);

    const before = {
        testType: test.testType,
        module: test.module || null,
        score: test.score ?? null,
        total: test.total ?? null,
        percentage: test.percentage ?? null,
    };

    const after = {
        testType: getStoredTestType(base, EENC_ONLY_MODULE),
        module: EENC_ONLY_MODULE,
        ...rescored,
    };

    return {
        before,
        after,
        patch: {
            ...test,
            testType: after.testType,
            baseTestType: base,
            module: EENC_ONLY_MODULE,
            score: rescored.score,
            total: rescored.total,
            percentage: rescored.percentage,
            sectionScores: computeSectionScores(sections, test.answers, test.manualScores),
            // Kept so the change is answerable, and reversible by hand.
            correctedFrom: before,
            correctedAt: new Date().toISOString(),
            correctedReason: 'EENC-only course was scored on neonatal questions it never covered',
        },
    };
}

// Per-part score cards (Part 1 EENC / Part 2 Newborn or Maternal).
const SectionScoreBreakdown = ({ sectionScores, compact = false }) => {
    const { t } = useTranslation();
    if (!Array.isArray(sectionScores) || sectionScores.length === 0) return null;

    if (compact) {
        return (
            <div className="flex flex-col gap-0.5">
                {sectionScores.map(sec => (
                    <span key={sec.key} className={`text-xs px-1.5 py-0.5 rounded border font-semibold ${getSectionTheme(sec.key).chip}`}>
                        P{sec.part} {sectionShortLabel(sec, t)}: {sec.score}/{sec.total}
                    </span>
                ))}
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4 text-start">
            {sectionScores.map(sec => (
                <div key={sec.key} className={`border-2 rounded-lg p-3 ${getSectionTheme(sec.key).chip}`}>
                    <div className="text-xs font-bold opacity-80">{t('course_tests.tests.part_n', 'Part {{part}}', { part: sec.part })}</div>
                    <div className="font-semibold">{sectionTitleLabel(sec, t)}</div>
                    <div className="text-2xl font-bold mt-1">{Number(sec.percentage || 0).toFixed(1)}%</div>
                    <div className="text-xs opacity-80">{t('course_tests.tests.n_of_total_points', '{{score}} / {{total}} points', { score: sec.score, total: sec.total })}</div>
                </div>
            ))}
        </div>
    );
};

// Arabic tests (ICCM, ETAT, Program Management, Community Midwives, the SSNB
// warmer test...) read right to left whatever language the app is set to.
// Decided from the question text itself, so a test in English stays left to
// right even when the app is in Arabic, and each question follows its own
// script when a test mixes the two.
const ARABIC_RE = /[\u0600-\u06FF]/g;
const LATIN_RE = /[A-Za-z]/g;
const scriptCounts = (text) => {
    const s = String(text || '');
    return { ar: (s.match(ARABIC_RE) || []).length, lat: (s.match(LATIN_RE) || []).length };
};
const questionText = (q) => [q?.text, ...((q?.options || []).map(o => o?.text))].join(' ');
export const isArabicText = (text) => { const c = scriptCounts(text); return c.ar > 0 && c.ar >= c.lat; };
export const isArabicQuestionSet = (questions = []) => {
    const total = (questions || []).reduce((acc, q) => {
        const c = scriptCounts(questionText(q));
        return { ar: acc.ar + c.ar, lat: acc.lat + c.lat };
    }, { ar: 0, lat: 0 });
    return total.ar > 0 && total.ar >= total.lat;
};

const asked = (id, standard) => {
    const { all, visible } = questionSet(id, standard);
    return { testQuestions: visible, allQuestions: all };
};

/**
 * Does this participant sit the ETAT operational guide test? A Program
 * Management course can teach more than one guide, so the result they already
 * have decides first, then their own sub-course, their group's, the course's.
 */
export const sitsEtatGuideTest = (course, participant, tests = []) => {
    if (course?.course_type !== 'Program Management') return false;
    const taken = participant && (tests || []).find((t) => t.participantId === participant.id
        && t.isDeleted !== true && t.isDeleted !== 'true' && Object.keys(t.answers || {}).length > 0);
    if (taken) return Object.keys(taken.answers).some((id) => ETAT_GUIDE_TEST_QUESTIONS.some((q) => q.id === id));
    const groups = course.facilitatorAssignments || [];
    const names = [
        [participant?.imci_sub_type],
        groups.filter((a) => participant?.group && a?.group === participant.group).map((a) => a.imci_sub_type),
        [...groups.map((a) => a?.imci_sub_type), course.imci_sub_type, course.director_imci_sub_type],
    ].map((list) => list.filter(Boolean)).find((list) => list.length) || [];
    return names.length > 0 && names.every((n) => subCourseKindOf(n, course.course_type) === 'etat_operational_guide');
};

const resolveTestConfig = (courseType, emoncSubCourse, ssnbSubCourse, etatGuide = false) => {
    let titles = [];

    if (courseType === 'ETAT') {
        titles = JOB_TITLES_ETAT;
        return { ...asked('test_ETAT', ETAT_TEST_QUESTIONS), testTitle: 'ETAT Pre/Post Test Entry', jobTitleOptions: titles, isIccm: false };
    }

    if (courseType === 'Comprehensive Package For Community Midwives') {
        titles = ["Community Midwife", "Health Visitor", "Doctor", "Medical Assistant", "Nursing Officer", "Health Assistant", "Support Staff"];
        return { ...asked('test_CPCM', CPCM_TEST_QUESTIONS), testTitle: 'Comprehensive Package For Community Midwives Test', jobTitleOptions: titles, isIccm: true };
    }

    if (courseType === 'Program Management') {
        titles = ["Manager", "Coordinator", "Doctor", "Medical Assistant", "Nursing Officer", "Health Assistant", "Support Staff"];
        if (etatGuide) return { ...asked('test_ETAT_GUIDE', ETAT_GUIDE_TEST_QUESTIONS), testTitle: 'ETAT Operational Guide Test', jobTitleOptions: titles, isIccm: false };
        return { ...asked('test_PROGRAM_MANAGEMENT', PROGRAM_MANAGEMENT_TEST_QUESTIONS), testTitle: 'Program Management (Operational Guide) Test', jobTitleOptions: titles, isIccm: false };
    }

    if (courseType === 'ICCM') {
        titles = ["Doctor", "Medical Assistant", "Nursing Officer", "Health Assistant", "Support Staff"];
        return { ...asked('test_ICCM', ICCM_TEST_QUESTIONS), testTitle: 'ICCM Pre/Post Test Entry', jobTitleOptions: titles, isIccm: true };
    }

    if (isEmoncCourseType(courseType)) {
        const eencOnly = emoncSubCourse === EENC_ONLY_MODULE || isEencOnlySubCourse(emoncSubCourse);
        const testSections = getTestSections(courseType, emoncSubCourse);
        // EENC first, whichever part it is shown as.
        const parts = [...testSections].reverse();
        return {
            testQuestions: parts.flatMap(sec => sec.questions),
            allQuestions: parts.flatMap(sec => sec.allQuestions),
            testTitle: eencOnly
                ? 'EENC Pre/Post Test'
                : `EmONC Pre/Post Test - ${emoncSubCourse}`,
            jobTitleOptions: JOB_TITLES_EMONC,
            isIccm: false,
            testSections
        };
    }

    if (isSsnbCourseType(courseType)) {
        const questionsToUse = ssnbSubCourse === 'Sepsis surveillance and management'
            ? asked('test_SSNB_SEPSIS', SSNB_SEPSIS_TEST_QUESTIONS)
            : ssnbSubCourse === 'CPAP training'
                ? asked('test_SSNB_CPAP', SSNB_CPAP_TEST_QUESTIONS)
                : asked('test_SSNB_WARMER', SSNB_WARMER_TEST_QUESTIONS);
        return { ...questionsToUse, testTitle: `SSNB Test - ${ssnbSubCourse}`, jobTitleOptions: JOB_TITLES_EMONC, isIccm: false };
    }

    if (courseType === 'IMNCI') {
        return { ...asked('test_IMNCI', IMNCI_TEST_QUESTIONS), testTitle: 'IMNCI Pre/Post Test Entry', jobTitleOptions: JOB_TITLES_EMONC, isIccm: false };
    }

    return { testQuestions: [], allQuestions: [], testTitle: 'Test Entry', jobTitleOptions: [], isIccm: false };
};

const TestResultScreen = ({ 
    participantName, testType, score, total, percentage, onBack, 
    canManageTests, onEdit, onDelete, isExistingResult, resultData, sectionScores
}) => {
    const { t } = useTranslation();
    const showMcqOnly = resultData?.hasOpenQuestions && !resultData?.isGraded;
    const displayPercent = showMcqOnly ? (resultData.mcqPercentage || 0) : percentage;
    const displayScore = showMcqOnly ? (resultData.mcqScore || 0) : score;
    const displayTotal = showMcqOnly ? (resultData.mcqTotal || 0) : total;

    const percent = displayPercent.toFixed(1);
    const scoreClass = percent >= 80 ? 'text-green-600' : percent >= 60 ? 'text-yellow-600' : 'text-red-600';

    return (
        <Card style={{ direction: 'ltr', textAlign: 'left' }}>
            <div className="p-6 text-center">
                <PageHeader title={t('course_tests.tests.test_result', 'Test Result')} subtitle={t('course_tests.tests.score_for', 'Score for {{name}} ({{testType}})', { name: participantName, testType })} />
                {isExistingResult && (
                    <div className="mb-6 p-3 bg-blue-50 text-blue-800 rounded-md border border-blue-200 inline-block">
                        {t('course_tests.tests.already_solved', 'You already solved the test.')}
                    </div>
                )}
                <div className="my-8">
                    <div className={`text-6xl font-bold ${scoreClass}`}>{percent}%</div>
                    {!resultData?.isLegacy && (
                        <div className="text-xl text-gray-700 mt-2">{t('course_tests.tests.total_points', '({{score}} / {{total}} Total Points)', { score: displayScore, total: displayTotal })}</div>
                    )}
                    {!resultData?.isLegacy && sectionScores && (
                        <div className="max-w-xl mx-auto mt-4">
                            <SectionScoreBreakdown sectionScores={sectionScores} />
                        </div>
                    )}
                    
                    {showMcqOnly ? (
                        <p className="text-sm text-blue-600 mt-4 font-medium max-w-lg mx-auto">
                            {t('course_tests.tests.mcq_only_note', '* Score reflects auto-graded multiple choice questions only. Open-ended questions will be graded later by a facilitator.')}
                        </p>
                    ) : (
                        !resultData?.isLegacy && (
                            <p className="text-sm text-gray-500 mt-4">{t('course_tests.tests.score_includes_both', 'Score includes both multiple-choice and manually graded questions.')}</p>
                        )
                    )}
                </div>
                <div className="flex justify-center gap-3">
                    <Button variant="secondary" onClick={onBack}>{t('course_tests.tests.back', 'Back')}</Button>
                    {canManageTests && !resultData?.isLegacy && (
                        <>
                            <Button variant="primary" onClick={onEdit}>{t('course_tests.tests.edit_grade_test', 'Edit / Grade Test')}</Button>
                            <Button variant="danger" onClick={onDelete}>{t('course_tests.tests.delete_test', 'Delete Test')}</Button>
                        </>
                    )}
                </div>
            </div>
        </Card>
    );
};

// --- Repair participant score fields written by the old data.js rule -------------------
// The participant profile has two boxes: pre_test_score and post_test_score. They should hold
// the participant's own module test (Newborn OR Maternal). The old rule sent every test that
// was not exactly 'pre-test' to post_test_score, so a Maternal PRE-test landed in the POST box.
// Here the boxes are rebuilt from the real test records of the participant's module.
const sameScore = (a, b) => {
    const hasA = a !== null && a !== undefined && a !== '';
    const hasB = b !== null && b !== undefined && b !== '';
    if (!hasA || !hasB) return hasA === hasB;
    return Math.abs(Number(a) - Number(b)) < 0.01;
};

const findEmoncScoreFieldFixes = (participants, tests, course) => {
    const courseType = course?.course_type;
    if (!isEmoncCourseType(courseType) || !Array.isArray(participants)) return [];
    const hasValue = (v) => v !== undefined && v !== null && v !== '';
    const isLive = (t) => t && t.isDeleted !== true && t.isDeleted !== 'true';
    const fixes = [];
    participants.forEach(p => {
        // The real test records decide, whichever module they belong to. (Using the participant's
        // assigned module instead meant that someone marked "Newborn" who actually sat the
        // Maternal test had their score removed rather than moved to the Pre-Test box.)
        const ownTests = (tests || []).filter(t => isLive(t) && t.participantId === p.id);
        if (ownTests.length === 0) return; // nothing to compare against; leave the profile alone
        const pre = ownTests.find(t => getBaseTestType(t.testType) === 'pre-test');
        const post = ownTests.find(t => getBaseTestType(t.testType) === 'post-test');
        const module = getTestRecordModule(pre || post, courseType);

        const fields = {};
        const changes = [];
        const change = (field, to) => { fields[field] = to; changes.push({ field, from: p[field], to }); };

        // Pre-Test box = their pre-test result; Post-Test box = their post-test result.
        if (pre) {
            if (!sameScore(p.pre_test_score, pre.percentage)) change('pre_test_score', pre.percentage);
        }
        if (post) {
            if (!sameScore(p.post_test_score, post.percentage)) change('post_test_score', post.percentage);
        } else if (hasValue(p.post_test_score) && pre && sameScore(p.post_test_score, pre.percentage)) {
            // No post-test, and the Post-Test box holds the pre-test score: the old rule put it there.
            change('post_test_score', null);
        }
        // Extra boxes written by an earlier version of this fix are not used any more.
        if (hasValue(p.pre_test_score_maternal)) change('pre_test_score_maternal', null);
        if (hasValue(p.post_test_score_maternal)) change('post_test_score_maternal', null);

        if (changes.length > 0) fixes.push({ participantId: p.id, name: p.name, group: p.group, module, fields, changes });
    });
    return fixes;
};

const TestScoresDashboard = ({ 
    courseId,
    courseType,
    course,
    modules = [null],
    participants, 
    participantTests = [], 
    onOpenEntry,
    onEdit,
    onDelete,
    onAssignModule,
    onScoreFieldsRepaired,
    canManageTests
}) => {
    const { t } = useTranslation();
    const isModuleSeparated = modules.some(Boolean);

    const scoreFieldFixes = useMemo(
        () => (isModuleSeparated && canManageTests ? findEmoncScoreFieldFixes(participants, participantTests, course) : []),
        [isModuleSeparated, canManageTests, participants, participantTests, course]
    );

    // EmONC: every participant is listed only under their own module.
    // A module table lists ONLY participants who actually sat that module's test
    // (a pre-test or a post-test result). Everyone else goes to the "no test yet" table.
    const participantsByModule = useMemo(() => {
        const map = { unassigned: [] };
        modules.forEach(m => { if (m) map[m] = []; });
        if (!isModuleSeparated) return map;
        participants.forEach(p => {
            let listed = false;
            modules.forEach(m => {
                if (!m) return;
                const hasResult = findParticipantTest(participantTests, p.id, 'pre-test', m, courseType)
                    || findParticipantTest(participantTests, p.id, 'post-test', m, courseType);
                if (hasResult) { map[m].push(p); listed = true; }
            });
            if (!listed) map.unassigned.push(p);
        });
        return map;
    }, [isModuleSeparated, participants, participantTests, courseType, modules]);
    const [repairState, setRepairState] = useState('idle'); // idle | working | done | error
    const [assigningId, setAssigningId] = useState(null);
    const [showRepairDetails, setShowRepairDetails] = useState(false);
    const SCORE_FIELD_LABELS = {
        pre_test_score: t('course_tests.tests.repair.field_pre', 'Pre-Test box'),
        post_test_score: t('course_tests.tests.repair.field_post', 'Post-Test box'),
        pre_test_score_maternal: t('course_tests.tests.repair.field_pre_maternal', 'Extra "Maternal Pre-Test" box (not used)'),
        post_test_score_maternal: t('course_tests.tests.repair.field_post_maternal', 'Extra "Maternal Post-Test" box (not used)')
    };
    const fmtFieldValue = (v) => (v === null || v === undefined || v === '') ? t('course_tests.tests.repair.empty', 'empty') : `${Number(v).toFixed(1)}%`;

    const handleRepairScoreFields = async () => {
        setRepairState('working');
        try {
            await repairParticipantScoreFields(scoreFieldFixes);
            if (onScoreFieldsRepaired) onScoreFieldsRepaired(scoreFieldFixes);
            setRepairState('done');
        } catch (e) {
            console.error(e);
            setRepairState('error');
        }
    };

    const getTest = (participant, type, module) => {
        const detailedTest = findParticipantTest(participantTests, participant.id, type, module, courseType);
        if (detailedTest) return detailedTest;

        // EmONC: the participant's pre_test_score / post_test_score fields cannot be linked to a module
        // (and the data layer may have written a Maternal pre-test into post_test_score), so only
        // real test records are shown. Other courses keep the legacy manual-score fallback.
        if (isModuleSeparated) return null;

        const legacyScore = type === 'pre-test' ? participant.pre_test_score : participant.post_test_score;
        if (legacyScore !== undefined && legacyScore !== null && legacyScore !== '') {
            return { 
                percentage: Number(legacyScore), 
                isLegacy: true, 
                isGraded: true, 
                hasOpenQuestions: false 
            };
        }
        
        return null;
    };

    const getScoreStyle = (percentage) => {
        if (percentage >= 80) return "text-green-700 font-bold bg-green-50 px-2 py-1 rounded";
        if (percentage >= 60) return "text-yellow-700 font-bold bg-yellow-50 px-2 py-1 rounded";
        return "text-red-700 font-bold bg-red-50 px-2 py-1 rounded";
    };

    // One column per test type, and (for EmONC) per module: Newborn + Maternal/Obstetric.
    const columns = [];
    ['pre-test', 'post-test'].forEach(type => {
        modules.forEach(module => columns.push({ type, module }));
    });

    const renderScoreCell = (p, { type, module }) => {
        const test = getTest(p, type, module);
        if (!test) {
            return canManageTests ? (
                <Button 
                    size="sm" 
                    variant="secondary" 
                    onClick={() => onOpenEntry(type, p.id, false, module)}
                    className="text-xs"
                >
                    {t('course_tests.tests.add_score', '+ Add Score')}
                </Button>
            ) : <span className="text-gray-400">-</span>;
        }

        const pct = Number(test.percentage || 0);
        const sections = !test.isLegacy && module ? getTestSections(courseType, module) : null;
        const sectionScores = sections
            ? (alignSectionScores(sections, test.sectionScores)
                || (test.answers ? computeSectionScores(sections, test.answers, test.manualScores) : null))
            : null;
        return (
            <>
                <div className="flex flex-col items-start gap-1">
                    <span className={getScoreStyle(pct)}>
                        {pct.toFixed(1)}%
                    </span>
                    <SectionScoreBreakdown sectionScores={sectionScores} compact />
                    {test.isLegacy && (
                        <span className="text-xs bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-bold "title={t('course_tests.tests.legacy_title', 'Score recorded using older version')}>
                            {t('course_tests.tests.legacy_record', 'Legacy Record')}
                        </span>
                    )}
                    {test.hasOpenQuestions && !test.isGraded && (
                        <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded font-bold ">
                            {t('course_tests.tests.pending_grade', 'Pending Grade')}
                        </span>
                    )}
                </div>
                <div className="flex gap-1">
                    {!test.isLegacy ? (
                        <>
                            <Button 
                                variant="icon" 
                                onClick={() => onEdit(p.id, type, module)}
                                title={t('course_tests.tests.view_edit_test', 'View/Edit Test')}
                                className="text-gray-500 hover:text-blue-600"
                            >
                                <Eye size={18} />
                            </Button>
                            {canManageTests && (
                                <Button 
                                    variant="icon" 
                                    onClick={() => onDelete(p.id, type, module)}
                                    title={t('course_tests.tests.delete_test', 'Delete Test')}
                                    className="text-gray-500 hover:text-red-600"
                                >
                                    <Trash2 size={18} />
                                </Button>
                            )}
                        </>
                    ) : (
                        canManageTests && (
                            <Button 
                                size="sm" 
                                variant="secondary" 
                                onClick={() => onOpenEntry(type, p.id, false, module)}
                                className="text-xs"
                                title={t('course_tests.tests.override_title', 'Override legacy score with new detailed test')}
                            >
                                {t('course_tests.tests.override', 'Override')}
                            </Button>
                        )
                    )}
                </div>
            </>
        );
    };

    const headers = [t('course_tests.tests.table.name', 'Name'), t('course_tests.tests.table.group', 'Group'), ...columns.map(c => t('course_tests.tests.table.result', '{{label}} Result', { label: formatTestLabel(c.type, c.module, t) }))];

    return (
        <div className="space-y-4" style={{ direction: 'ltr', textAlign: 'left' }}>
             <div className="flex justify-between items-center">
                 <h2 className="text-xl font-bold text-gray-800">{t('course_tests.tests.overview_title', 'Test Scores Overview')}</h2>
                 <div className="flex gap-2">
                     {/* Every shared link defines the test type (and module for EmONC), so participants cannot change it */}
                     <div className="inline-flex items-center gap-2">
                        <Share2 size={16} className="text-gray-500" />
                        <Select
                            value=""
                            onChange={(e) => {
                                const [type, module] = e.target.value.split('|');
                                if (!type) return;
                                const params = new URLSearchParams();
                                params.set('type', type === 'pre-test' ? 'pre' : 'post');
                                if (module) params.set('module', module);
                                const link = `${publicBaseUrl()}/public/test/course/${courseId}?${params.toString()}`;
                                navigator.clipboard.writeText(link)
                                    .then(() => notify(t('course_tests.tests.link_copied_label', '{{label}} link copied to clipboard!', { label: formatTestLabel(type, module || null, t) })))
                                    .catch(() => notify(t('course_tests.tests.copy_link_failed', 'Failed to copy link.')));
                            }}
                            title={t('course_tests.tests.copy_public_link', 'Copy public link for test entry')}
                        >
                            <option value="">{t('course_tests.tests.share_test_form_menu', 'Share Test Form...')}</option>
                            {['pre-test', 'post-test'].flatMap(type => modules.map(module => (
                                <option key={`${type}-${module || 'default'}`} value={`${type}|${module || ''}`}>
                                    {t('course_tests.tests.copy_label_link', 'Copy {{label}} link', { label: formatTestLabel(type, module, t) })}
                                </option>
                            )))}
                        </Select>
                     </div>
                     {canManageTests && (
                         <Button onClick={() => onOpenEntry('pre-test', null, true)}>
                             <PlusCircle size={16} className="me-2" />
                             {t('course_tests.tests.register_new_participant', 'Register New Participant')}
                         </Button>
                     )}
                 </div>
             </div>

             {isModuleSeparated && scoreFieldFixes.length > 0 && repairState !== 'done' && (
                 <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 flex flex-wrap items-center justify-between gap-3">
                     <div className="text-sm">
                         <div className="font-bold">{t('course_tests.tests.repair.headline', '{{count}} participant(s) show a wrong Pre/Post-Test score in the Participants list.', { count: scoreFieldFixes.length })}</div>
                         <div>
                             {t('course_tests.tests.repair.explanation', 'Their test results below are correct. Only the copy on the participant profile is wrong: an older version put the Maternal pre-test score in the Post-Test box instead of the Pre-Test box. "Fix now" copies each participant\'s own module result into the right box.')}
                         </div>
                         {repairState === 'error' && <div className="text-red-700 font-semibold mt-1">{t('course_tests.tests.repair.failed', 'Repair failed. Please try again.')}</div>}
                     </div>
                     <div className="flex gap-2">
                         <Button variant="secondary" onClick={() => setShowRepairDetails(v => !v)}>
                             {showRepairDetails ? t('course_tests.tests.repair.hide_changes', 'Hide changes') : t('course_tests.tests.repair.show_changes', 'Show what will change')}
                         </Button>
                         <Button onClick={handleRepairScoreFields} disabled={repairState === 'working'}>
                             {repairState === 'working' ? t('course_tests.tests.repair.fixing', 'Fixing...') : t('course_tests.tests.repair.fix_now', 'Fix now')}
                         </Button>
                     </div>
                     {showRepairDetails && (
                         <div className="w-full bg-white rounded border border-amber-200 overflow-x-auto">
                             <div className="text-xs text-gray-600 p-2 border-b">
                                 {t('course_tests.tests.repair.only_fields', 'Only these profile fields change. Test records, answers and scores in the tables below are not touched.')}
                             </div>
                             <table className="w-full text-sm">
                                 <thead className="bg-amber-100">
                                     <tr>
                                         <th className="p-2 text-start">{t('course_tests.tests.table.participant', 'Participant')}</th>
                                         <th className="p-2 text-start">{t('course_tests.tests.table.group', 'Group')}</th>
                                         <th className="p-2 text-start">{t('course_tests.tests.table.module', 'Module')}</th>
                                         <th className="p-2 text-start">{t('course_tests.tests.repair.profile_field', 'Profile field')}</th>
                                         <th className="p-2 text-center">{t('course_tests.tests.repair.now', 'Now')}</th>
                                         <th className="p-2 text-center">{t('course_tests.tests.repair.after_fix', 'After fix')}</th>
                                     </tr>
                                 </thead>
                                 <tbody>
                                     {scoreFieldFixes.flatMap(fix => fix.changes.map((c, idx) => (
                                         <tr key={`${fix.participantId}-${c.field}`} className="border-t">
                                             <td className="p-2 font-medium">{idx === 0 ? fix.name : ''}</td>
                                             <td className="p-2">{idx === 0 ? (fix.group || '-') : ''}</td>
                                             <td className="p-2">{idx === 0 ? (fix.module ? moduleShortLabel(fix.module, t) : '-') : ''}</td>
                                             <td className="p-2">{SCORE_FIELD_LABELS[c.field] || c.field}</td>
                                             <td className={`p-2 text-center ${c.to === null ? 'text-red-700 line-through' : 'text-gray-500'}`}>{fmtFieldValue(c.from)}</td>
                                             <td className={`p-2 text-center font-semibold ${c.to === null ? 'text-gray-500' : 'text-green-700'}`}>{c.to === null ? t('course_tests.tests.repair.removed', 'removed') : fmtFieldValue(c.to)}</td>
                                         </tr>
                                     )))}
                                 </tbody>
                             </table>
                         </div>
                     )}
                 </div>
             )}
             {repairState === 'done' && (
                 <div className="p-3 rounded-lg border border-green-300 bg-green-50 text-green-800 text-sm font-semibold">
                     {t('course_tests.tests.repair.done', 'Participant score fields fixed. Refresh the page to see the corrected values in the Participants list.')}
                 </div>
             )}

             {isModuleSeparated ? (
                 // EmONC: one table per module so Newborn and Maternal/Obstetric scores are not mixed.
                 <div className="space-y-8">
                     {modules.map(module => {
                         const theme = getSectionTheme(module === 'Emergency Maternal Care' ? 'maternal' : 'newborn');
                         const moduleColumns = columns.filter(c => c.module === module);
                         const moduleHeaders = [t('course_tests.tests.table.name', 'Name'), t('course_tests.tests.table.group', 'Group'), ...moduleColumns.map(c => t('course_tests.tests.table.result', '{{label}} Result', { label: testTypeLabel(c.type, t) }))];
                         const statsFor = (type) => {
                             const tests = participants.filter(p => !isPracticeParticipant(p)).map(p => getTest(p, type, module)).filter(Boolean);
                             const avg = tests.length ? tests.reduce((acc, t) => acc + Number(t.percentage || 0), 0) / tests.length : null;
                             return { count: tests.length, avg };
                         };
                         const moduleParticipants = participantsByModule[module] || [];
                         const statsForModule = (type) => {
                             const tests = moduleParticipants.filter(p => !isPracticeParticipant(p)).map(p => getTest(p, type, module)).filter(Boolean);
                             const avg = tests.length ? tests.reduce((acc, t) => acc + Number(t.percentage || 0), 0) / tests.length : null;
                             return { count: tests.length, avg };
                         };
                         const preStats = statsForModule('pre-test');
                         const postStats = statsForModule('post-test');
                         return (
                             <section key={module} className={`rounded-xl border-2 ${theme.wrapper} overflow-hidden shadow-sm`}>
                                 <div className={`${theme.header} text-white px-5 py-3 flex flex-wrap justify-between items-center gap-2`}>
                                     <h3 className="text-lg md:text-xl font-extrabold">
                                         {moduleFullLabel(module, t)}
                                     </h3>
                                     <div className="text-xs md:text-sm font-semibold flex flex-wrap gap-4">
                                         <span>{t('course_tests.tests.participants_with_results', '{{count}} participants with results', { count: moduleParticipants.length })}</span>
                                         <span>t('course_tests.tests.pre_test', 'Pre-Test'): {t('course_tests.tests.n_done', '{{count}} done', { count: preStats.count })}{preStats.avg !== null ? ` · ${t('course_tests.tests.avg_pct', 'avg {{pct}}%', { pct: preStats.avg.toFixed(1) })}` : ''}</span>
                                         <span>t('course_tests.tests.post_test', 'Post-Test'): {t('course_tests.tests.n_done', '{{count}} done', { count: postStats.count })}{postStats.avg !== null ? ` · ${t('course_tests.tests.avg_pct', 'avg {{pct}}%', { pct: postStats.avg.toFixed(1) })}` : ''}</span>
                                     </div>
                                 </div>
                                 <div className="bg-white">
                                     <Table headers={moduleHeaders}>
                                        {moduleParticipants.length === 0 ? (
                                            <tr><td colSpan={moduleHeaders.length} className="text-center p-4">{t('course_tests.tests.no_module_results', 'No results recorded for this module yet.')}</td></tr>
                                        ) : (
                                            moduleParticipants.map(p => (
                                                <tr key={p.id} className="hover:bg-gray-50">
                                                    <td className="p-4 border font-medium">{p.name}{isPracticeParticipant(p) && <span className="ms-2 px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-bold">{t('course_tests.tests.practice', 'Practice')}</span>}</td>
                                                    <td className="p-4 border">{p.group || '-'}</td>
                                                    {moduleColumns.map(col => (
                                                        <td key={col.type} className="p-4 border">
                                                            <div className="flex items-center gap-4">
                                                                {renderScoreCell(p, col)}
                                                            </div>
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))
                                        )}
                                     </Table>
                                 </div>
                             </section>
                         );
                     })}

                     {participantsByModule.unassigned.length > 0 && (
                         <section className="rounded-xl border-2 border-gray-300 overflow-hidden shadow-sm">
                             <div className="bg-gray-600 text-white px-5 py-3">
                                 <h3 className="text-lg font-extrabold">{t('course_tests.tests.no_result_yet', 'No test result yet ({{count}} participants)', { count: participantsByModule.unassigned.length })}</h3>
                                 <div className="text-xs md:text-sm">
                                     {t('course_tests.tests.no_result_yet_help', 'They have not sat the Newborn or the Maternal test. Once a result is recorded they move to that module\'s table. The Module column shows the test they are expected to take, and can be set here.')}
                                 </div>
                             </div>
                             <div className="bg-white">
                                 <Table headers={[t('course_tests.tests.table.name', 'Name'), t('course_tests.tests.table.group', 'Group'), t('course_tests.tests.table.expected_module', 'Expected module'), ...modules.map(m => t('course_tests.tests.table.add_module_test', 'Add {{module}} Test', { module: moduleShortLabel(m, t) }))]}>
                                     {participantsByModule.unassigned.map(p => {
                                         const expected = getParticipantAssignedModule(p, course);
                                         return (
                                             <tr key={p.id} className="hover:bg-gray-50">
                                                 <td className="p-4 border font-medium">{p.name}{isPracticeParticipant(p) && <span className="ms-2 px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-bold">{t('course_tests.tests.practice', 'Practice')}</span>}</td>
                                                 <td className="p-4 border">{p.group || '-'}</td>
                                                 <td className="p-4 border">
                                                     {canManageTests && onAssignModule ? (
                                                         <Select
                                                             value={expected || ''}
                                                             disabled={assigningId === p.id}
                                                             onChange={async (e) => {
                                                                 const value = e.target.value;
                                                                 if (!value) return;
                                                                 setAssigningId(p.id);
                                                                 try { await onAssignModule(p, value); } finally { setAssigningId(null); }
                                                             }}
                                                         >
                                                             <option value="">{assigningId === p.id ? t('course_tests.tests.saving', 'Saving...') : t('course_tests.tests.not_set_option', '-- Not set --')}</option>
                                                             {modules.map(m => (
                                                                 <option key={m} value={m}>{moduleFullLabel(m, t)}</option>
                                                             ))}
                                                         </Select>
                                                     ) : <span className="text-gray-400">{expected ? moduleShortLabel(expected, t) : t('course_tests.tests.not_set', 'Not set')}</span>}
                                                 </td>
                                                 {modules.map(m => (
                                                     <td key={m} className="p-4 border">
                                                         {canManageTests ? (
                                                             <Button size="sm" variant="secondary" className="text-xs" onClick={() => onOpenEntry('pre-test', p.id, false, m)}>
                                                                 {t('course_tests.tests.add_pre_test', '+ Add Pre-Test')}
                                                             </Button>
                                                         ) : <span className="text-gray-400">-</span>}
                                                     </td>
                                                 ))}
                                             </tr>
                                         );
                                     })}
                                 </Table>
                             </div>
                         </section>
                     )}
                 </div>
             ) : (
             <Table headers={headers}>
                {participants.length === 0 ? (
                    <tr><td colSpan={headers.length} className="text-center p-4">{t('course_tests.tests.no_participants', 'No participants found.')}</td></tr>
                ) : (
                    participants.map(p => (
                        <tr key={p.id} className="hover:bg-gray-50">
                            <td className="p-4 border font-medium">{p.name}{isPracticeParticipant(p) && <span className="ms-2 px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-bold">{t('course_tests.tests.practice', 'Practice')}</span>}</td>
                            <td className="p-4 border">{p.group || '-'}</td>
                            {columns.map(col => (
                                <td key={`${col.type}-${col.module || 'default'}`} className="p-4 border">
                                    <div className="flex items-center gap-4">
                                        {renderScoreCell(p, col)}
                                    </div>
                                </td>
                            ))}
                        </tr>
                    ))
                )}
             </Table>
             )}
        </div>
    );
};

const FacilitySelectionModal = ({ 
    isOpen, 
    onClose, 
    options, 
    onSelect
}) => {
    const { t } = useTranslation();
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        if (isOpen) setSearchTerm('');
    }, [isOpen]);

    const filteredOptions = useMemo(() => {
        if (!searchTerm) return options;
        return options.filter(opt => 
            textIncludes(opt.name, searchTerm)
        );
    }, [options, searchTerm]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('course_tests.tests.select_facility', 'Select Health Facility')}>
            <div className="p-4 flex flex-col h-[60vh]" style={{ direction: 'ltr', textAlign: 'left' }}>
                <div className="mb-4">
                    <Input 
                        placeholder={t('course_tests.tests.search_facility', 'Search for a facility...')} 
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        autoFocus
                    />
                </div>
                
                <div className="flex-1 overflow-y-auto border rounded-md divide-y">
                    {filteredOptions.length > 0 ? (
                        filteredOptions.map(opt => (
                            <button
                                key={opt.id}
                                className="w-full text-start p-3 hover:bg-sky-50 transition-colors focus:outline-none focus:bg-sky-50"
                                onClick={() => {
                                    onSelect(opt);
                                    onClose();
                                }}
                            >
                                {opt.name}
                            </button>
                        ))
                    ) : (
                        <div className="p-4 text-center text-gray-500">
                            {t('course_tests.tests.no_facilities_match', 'No facilities found matching "{{term}}"', { term: searchTerm })}
                        </div>
                    )}
                </div>
            </div>
        </Modal>
    );
};

// Corrects the results of this course's EENC-only participants, showing every
// change before it makes any of them.
//
// Scoped to one course on purpose. A button that silently rewrites scored
// assessment records across the whole database is not something anybody should
// be able to press by accident, and the person running it knows which course
// was mis-scored.
function EencResultCorrection({ course, participants, participantTests, onSaveTest, onSaveParticipant }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);

    const byId = useMemo(
        () => new Map((participants || []).map((p) => [p.id, p])),
        [participants]);

    const pending = useMemo(() => (participantTests || [])
        .map((test) => {
            const participant = byId.get(test.participantId);
            const revision = reviseEencOnlyTest(test, participant);
            return revision ? { test, participant, ...revision } : null;
        })
        .filter(Boolean), [participantTests, byId]);

    if (!pending.length && !done) return null;

    const apply = async () => {
        setBusy(true);
        let changed = 0;
        try {
            for (const item of pending) {
                const { id: _ignored, ...record } = item.patch;
                await onSaveTest({ ...record, id: item.test.id });
                // The participant's own Pre/Post box shows the same figure, so
                // leaving it behind would put two different scores for one test
                // on two different screens.
                if (onSaveParticipant && item.participant && item.patch.participantScoreField) {
                    await onSaveParticipant({
                        ...item.participant,
                        [item.patch.participantScoreField]: Number(item.after.percentage.toFixed(1)),
                    }, null);
                }
                changed += 1;
            }
            setDone(changed);
            notify(`تم تصحيح ${changed} نتيجة.`, 'success');
        } catch (e) {
            console.error('Could not correct the EENC results:', e);
            notify(`تعذر إكمال التصحيح. ${e?.message || ''}`.trim(), 'error');
        } finally {
            setBusy(false);
            setOpen(false);
        }
    };

    return (
        <>
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center gap-3">
                <AlertTriangle size={18} className="text-amber-700 shrink-0" />
                <div className="flex-1 text-sm text-amber-900">
                    {done !== null ? (
                        <>{done === 1 ? t('course_tests.tests.eenc_fix.one_corrected', '1 result corrected.') : t('course_tests.tests.eenc_fix.n_corrected', '{{count}} results corrected.', { count: done })}</>
                    ) : (
                        <>
                            <strong>{pending.length === 1 ? t('course_tests.tests.eenc_fix.one_result', '1 result') : t('course_tests.tests.eenc_fix.n_results', '{{count}} results', { count: pending.length })}</strong>{' '}
                            {t('course_tests.tests.eenc_fix.banner', 'on this course were scored on neonatal questions the participants were never taught, because their sub-course is EENC only.')}
                        </>
                    )}
                </div>
                {done === null && (
                    <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
                        {t('course_tests.tests.eenc_fix.review', 'Review and correct')}
                    </Button>
                )}
            </div>

            <Modal isOpen={open} onClose={() => setOpen(false)} title={t('course_tests.tests.eenc_fix.modal_title', 'Correct the EENC-only results')}>
                <div className="space-y-4">
                    <p className="text-sm text-gray-600">
                        {t('course_tests.tests.eenc_fix.explanation', 'Each result below is re-scored over the EENC questions only, using the answers already recorded. No answer is changed — the questions the participant was never asked simply stop counting against them. What each record said before is kept on it.')}
                    </p>

                    <div className="border rounded max-h-72 overflow-y-auto">
                        <table className="w-full text-sm text-start">
                            <thead className="bg-slate-100 sticky top-0">
                                <tr>
                                    <th className="p-2">{t('course_tests.tests.table.participant', 'Participant')}</th>
                                    <th className="p-2">{t('course_tests.tests.table.test', 'Test')}</th>
                                    <th className="p-2 text-center">{t('course_tests.tests.table.before', 'Before')}</th>
                                    <th className="p-2 text-center">{t('course_tests.tests.table.after', 'After')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {pending.map((item) => (
                                    <tr key={item.test.id}>
                                        <td className="p-2">{item.participant?.name || item.test.participantId}</td>
                                        <td className="p-2 text-xs text-gray-500">{item.before.testType}</td>
                                        <td className="p-2 text-center text-gray-500">
                                            {item.before.score}/{item.before.total}
                                            {' '}({Number(item.before.percentage || 0).toFixed(0)}%)
                                        </td>
                                        <td className="p-2 text-center font-bold text-emerald-700">
                                            {item.after.score}/{item.after.total}
                                            {' '}({item.after.percentage.toFixed(0)}%)
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t">
                        <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>{t('course_tests.tests.cancel', 'Cancel')}</Button>
                        <Button onClick={apply} disabled={busy}>
                            {busy ? t('course_tests.tests.eenc_fix.correcting', 'Correcting…') : (pending.length === 1 ? t('course_tests.tests.eenc_fix.correct_one', 'Correct 1 result') : t('course_tests.tests.eenc_fix.correct_n', 'Correct {{count}} results', { count: pending.length }))}
                        </Button>
                    </div>
                </div>
            </Modal>
        </>
    );
}

export const CourseTestForm = withCourseForms(CourseTestFormBody);

function CourseTestFormBody({ 
    course, 
    participants, 
    participantTests = [], 
    onSave, 
    onCancel, 
    initialParticipantId = '',
    onSaveTest,
    onSaveParticipant, 
    isPublicView = false,
    canManageTests = false,
    testType: initialTestType
}) {
    const { t, i18n } = useTranslation();
    const i18nLang = i18n.language;
    const subCourseDocs = useSubCourseDocs();
    const normalizeTestType = normalizeTestTypeValue;

    const courseType = course?.course_type;
    const selectableModules = getSelectableModules(courseType);
    const separatelyStoredModules = getSeparatelyStoredModules(courseType);

    const rawLockedModule = getQueryParam('module');
    // Ignore a ?module= value that does not belong to this course type.
    const lockedModule = rawLockedModule && (selectableModules.length === 0 || selectableModules.includes(rawLockedModule)) ? rawLockedModule : null;
    // Test type fixed by the shared link (?type=pre / ?type=post) or by the page that opened the form.
    const lockedType = normalizeTestTypeValue(getQueryParam('type')) || null;
    const presetTestType = lockedType || normalizeTestTypeValue(initialTestType) || null;

    // --- Auto-assign sub-course from course facilitator assignments for shared (public) links ---
    // Only lock automatically when the course teaches exactly ONE testable module.
    // (Previously the FIRST facilitator's module was always locked, so a course with both
    //  Newborn and Maternal facilitators could never open the Maternal/Obstetric part.)
    const autoSubCourse = useMemo(() => {
        if (!isPublicView || !course?.facilitatorAssignments?.length) return null;
        const subTypes = [...new Set(course.facilitatorAssignments.map(a => a.imci_sub_type).filter(Boolean))];
        const candidates = selectableModules.length
            ? [...new Set(subTypes.map(st => testModuleOf(st, courseType)).filter(m => selectableModules.includes(m)))]
            : subTypes;
        return candidates.length === 1 ? candidates[0] : null;
    }, [isPublicView, course, courseType, selectableModules, subCourseDocs]); // eslint-disable-line react-hooks/exhaustive-deps

    const effectiveLockedModule = lockedModule || (isPublicView ? autoSubCourse : null);

    const [viewMode, setViewMode] = useState(isPublicView ? 'entry' : 'dashboard'); 
    
    const [emoncSubCourse, setEmoncSubCourse] = useState(() => {
        if (isEmoncCourseType(courseType) && EMONC_TEST_MODULES.includes(effectiveLockedModule)) return effectiveLockedModule;
        return EMONC_DEFAULT_MODULE;
    });

    const [ssnbSubCourse, setSsnbSubCourse] = useState(() => {
        if (isSsnbCourseType(courseType) && SSNB_TEST_MODULES.includes(effectiveLockedModule)) return effectiveLockedModule;
        return 'Portable warmer training'; 
    });

    // Module used to store/look up results (EmONC only; null for single-test courses).
    // The module actually used for the questions and for storing the result.
    // A module fixed by the link always wins over the dropdown value.
    const activeEmoncModule = effectiveLockedModule && EMONC_TEST_MODULES.includes(effectiveLockedModule)
        ? effectiveLockedModule
        : emoncSubCourse;
    // SSNB: results are looked up and saved per module too (warmer, CPAP, KMC, sepsis).
    const currentModule = separatelyStoredModules.length ? activeEmoncModule : (isSsnbCourseType(courseType) ? ssnbSubCourse : null);

    const isProgramManagement = course?.course_type === 'Program Management';

    // Sync sub-course state when auto-detected from course facilitator assignments (shared public links)
    useEffect(() => {
        if (!isPublicView || !autoSubCourse || lockedModule) return;
        if (isEmoncCourseType(courseType) && EMONC_TEST_MODULES.includes(autoSubCourse)) {
            setEmoncSubCourse(autoSubCourse);
        }
        if (isSsnbCourseType(courseType) && SSNB_TEST_MODULES.includes(autoSubCourse)) {
            setSsnbSubCourse(autoSubCourse);
        }
    }, [autoSubCourse, isPublicView, courseType, lockedModule]);

    const [selectedParticipantId, setSelectedParticipantId] = useState(initialParticipantId);
    const [localParticipants, setLocalParticipants] = useState(participants);
    const etatGuide = sitsEtatGuideTest(course, localParticipants?.find((p) => p.id === selectedParticipantId), participantTests);

    // Enforce left-to-right alignment across all test views and course types
    const { testQuestions: currentQuestions, allQuestions, testTitle, jobTitleOptions, isIccm, testSections = null } = useMemo(
        () => resolveTestConfig(courseType, activeEmoncModule, ssnbSubCourse, etatGuide),
        [courseType, activeEmoncModule, ssnbSubCourse, etatGuide]
    );

    const [testType, setTestType] = useState(() => presetTestType || 'pre-test'); 
    // True when the test type was decided before the setup screen (shared link, prop, or dashboard column).
    const [isTestTypePresetByFlow, setIsTestTypePresetByFlow] = useState(false);
    const isTestTypeLocked = !!presetTestType || isTestTypePresetByFlow;
    
    const [answers, setAnswers] = useState(() => initializeAnswers(currentQuestions));
    const [manualScores, setManualScores] = useState({});
    const [error, setError] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [submissionResult, setSubmissionResult] = useState(null);
    const [isSetupModalOpen, setIsSetupModalOpen] = useState(true); 
    useLeaveGuard(viewMode === 'entry' && !isSetupModalOpen && !submissionResult);
    const [selectedSetupGroup, setSelectedSetupGroup] = useState(''); 
    const [isEditing, setIsEditing] = useState(false);
    const [isNewParticipantModalOpen, setIsNewParticipantModalOpen] = useState(false);

    const [isFacilitySelectorOpen, setIsFacilitySelectorOpen] = useState(false);
    const [showParticipantSuccessModal, setShowParticipantSuccessModal] = useState(false);
    const [showTestSubmitSuccessModal, setShowTestSubmitSuccessModal] = useState(false);
    const [lastSubmissionStats, setLastSubmissionStats] = useState(null);

    const courseStates = useMemo(() => course?.states || (course?.state ? course.state.split(',').map(s=>s.trim()) : []), [course]);
    const courseLocalities = useMemo(() => course?.localities || (course?.locality ? course.locality.split(',').map(l=>l.trim()) : []), [course]);

    const isFederal = useMemo(() => isFederalCourse(course), [course]);

    // Federal course => participants can belong to any state, not only the host state(s).
    const selectableStates = useMemo(
        () => (isFederal ? getAllStateOptions() : courseStates.filter(s => !isFederalValue(s))),
        [isFederal, courseStates]
    );

    const [newParticipantState, setNewParticipantState] = useState((!isFederal && courseStates.length === 1 && !isFederalValue(courseStates[0])) ? courseStates[0] : '');
    const [newParticipantLocality, setNewParticipantLocality] = useState((!isFederal && courseLocalities.length === 1 && !isFederalValue(courseLocalities[0])) ? courseLocalities[0] : '');
    const selectableLocalities = useMemo(() => {
        if (!newParticipantState) return [];
        const all = getLocalityOptionsForState(newParticipantState);
        if (isFederal) return all;
        return all.filter(l => courseLocalities.includes(l.en) || courseLocalities.includes(l.ar));
    }, [newParticipantState, isFederal, courseLocalities]);

    const [newParticipantCenter, setNewParticipantCenter] = useState('');
    const [newParticipantDepartment, setNewParticipantDepartment] = useState('');
    // Where the new participant comes from: a health facility (the usual case)
    // or a programme such as the National Child Health Program, whose staff
    // belong to no facility.
    const [newParticipantAffiliation, setNewParticipantAffiliation] = useState('facility');
    const [newParticipantProgram, setNewParticipantProgram] = useState('');
    const [selectedFacilityId, setSelectedFacilityId] = useState(null);
    const [facilitiesInLocality, setFacilitiesInLocality] = useState([]);
    const [isLoadingFacilities, setIsLoadingFacilities] = useState(false);
    const [newParticipantName, setNewParticipantName] = useState('');
    // The name in each language, for the certificate in that language.
    const [newNameEn, setNewNameEn] = useState('');
    const [newNameAr, setNewNameAr] = useState('');
    const [newParticipantPhone, setNewParticipantPhone] = useState('');
    const [newParticipantGroup, setNewParticipantGroup] = useState('Group A');
    const [newParticipantJob, setNewParticipantJob] = useState('');
    const [newParticipantJobOther, setNewParticipantJobOther] = useState('');
    const [isParticipantInfoSaved, setIsParticipantInfoSaved] = useState(false);
    const [participantNameForDisplay, setParticipantNameForDisplay] = useState('');

    useEffect(() => {
        if (lockedType) {
            setTestType(lockedType);
        } else if (initialTestType) {
            setTestType(normalizeTestType(initialTestType));
        }
    }, [initialTestType]);

    useEffect(() => { setLocalParticipants(participants); }, [participants]);

    const uniqueGroups = useMemo(() => {
        const groupSet = new Set(localParticipants.map(p => p.group).filter(Boolean));
        return Array.from(groupSet).sort();
    }, [localParticipants]);

   const sortedParticipants = useMemo(() => {
        return [...localParticipants]
            .filter(p => p && p.name && p.isDeleted !== true && p.isDeleted !== "true") 
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [localParticipants]);

    // EmONC: a shared link for one module only lists that module's participants (plus those not yet assigned).
    // The participant list follows the module of the test being entered: someone sitting the
    // Newborn test must not appear in the Maternal (obstetric) list and the other way round.
    const setupModule = isEmoncCourseType(courseType) ? activeEmoncModule : null;

    const moduleEligibleParticipants = useMemo(() => {
        if (!setupModule) return sortedParticipants;
        const otherModule = EMONC_TEST_MODULES.find(m => m !== setupModule);
        return sortedParticipants.filter(p => {
            // Already sat this module's test -> always listed (to view or add the other test type).
            const hasThisModule = findParticipantTest(participantTests, p.id, 'pre-test', setupModule, courseType)
                || findParticipantTest(participantTests, p.id, 'post-test', setupModule, courseType);
            if (hasThisModule) return true;
            // Sat the other module's test -> they are not in this module.
            const hasOtherModule = otherModule && (findParticipantTest(participantTests, p.id, 'pre-test', otherModule, courseType)
                || findParticipantTest(participantTests, p.id, 'post-test', otherModule, courseType));
            if (hasOtherModule) return false;
            // No test yet: follow the module recorded for them, if any.
            const assigned = getParticipantAssignedModule(p, course);
            return !assigned || assigned === setupModule;
        });
    }, [sortedParticipants, setupModule, courseType, course, participantTests, subCourseDocs]); // eslint-disable-line react-hooks/exhaustive-deps

    const filteredSetupParticipants = useMemo(() => {
        let filtered = moduleEligibleParticipants;
        if (selectedSetupGroup) filtered = filtered.filter(p => p.group === selectedSetupGroup);
        return filtered;
    }, [moduleEligibleParticipants, selectedSetupGroup]);

    const setupGroups = useMemo(() => {
        return Array.from(new Set(moduleEligibleParticipants.map(p => p.group).filter(Boolean))).sort();
    }, [moduleEligibleParticipants]);

    // The module comes from the selected participant's group (they only take their own module's test).
    const selectedParticipantModule = useMemo(() => {
        if (!isEmoncCourseType(courseType) || !selectedParticipantId || selectedParticipantId === 'addNew') return null;
        const participant = localParticipants.find(p => p.id === selectedParticipantId);
        return getParticipantTestModule(participant, course, participantTests);
    }, [courseType, selectedParticipantId, localParticipants, course, participantTests, subCourseDocs]); // eslint-disable-line react-hooks/exhaustive-deps

    // Selecting another module must not keep a participant who does not belong to it.
    useEffect(() => {
        if (!setupModule || !selectedParticipantId || selectedParticipantId === 'addNew') return;
        if (!moduleEligibleParticipants.some(p => p.id === selectedParticipantId)) setSelectedParticipantId('');
    }, [setupModule, moduleEligibleParticipants]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        // A module fixed by the shared link or by the dashboard column must never be changed by
        // the participant's own module: the test that opens has to be the one that was selected.
        if (effectiveLockedModule) return;
        if (isSetupModalOpen && selectedParticipantModule && selectedParticipantModule !== emoncSubCourse) {
            setEmoncSubCourse(selectedParticipantModule);
        }
    }, [isSetupModalOpen, selectedParticipantModule, effectiveLockedModule]); // eslint-disable-line react-hooks/exhaustive-deps
    
    // Results for the selected participant, for the CURRENT module only (EmONC: Newborn vs Maternal).
    const existingResults = useMemo(() => {
        const results = { 'pre-test': null, 'post-test': null };
        if (!selectedParticipantId || !participantTests) return results;
        results['pre-test'] = findParticipantTest(participantTests, selectedParticipantId, 'pre-test', currentModule, courseType);
        results['post-test'] = findParticipantTest(participantTests, selectedParticipantId, 'post-test', currentModule, courseType);
        return results;
    }, [selectedParticipantId, participantTests, currentModule, courseType]);

    // Editing a saved test shows the questions it was asked, not today's list.
    const editedAnswers = isEditing ? existingResults[testType]?.answers : null;
    const testQuestions = useMemo(
        () => (editedAnswers ? allQuestions.filter(q => askedIn(q, editedAnswers)) : currentQuestions),
        [editedAnswers, allQuestions, currentQuestions]
    );

    const getQuestionsForModule = (module, answered = null) => {
        const config = module && isEmoncCourseType(courseType) ? resolveTestConfig(courseType, module, ssnbSubCourse) : { testQuestions: currentQuestions, allQuestions };
        return answered ? config.allQuestions.filter(q => askedIn(q, answered)) : config.testQuestions;
    };

    const handleDashboardEdit = (pId, type, module = null) => {
        if (module && isEmoncCourseType(courseType)) setEmoncSubCourse(module);
        const questionsForEntry = getQuestionsForModule(module);
        setSelectedParticipantId(pId);
        setTestType(type);
        setIsTestTypePresetByFlow(true);
        setViewMode('entry');
        
        const result = findParticipantTest(participantTests, pId, type, module, courseType);
        if (result) {
            setAnswers(result.answers || initializeAnswers(questionsForEntry));
            setManualScores(initializeManualScores(getQuestionsForModule(module, result.answers), result.manualScores));
            setIsEditing(true);
            setIsSetupModalOpen(false); 
        }
    };

    const handleDashboardAdd = (type, pId = null, isNewUser = false, module = null) => {
        if (module && isEmoncCourseType(courseType)) setEmoncSubCourse(module);
        const questionsForEntry = getQuestionsForModule(module);
        setTestType(type);
        setIsTestTypePresetByFlow(true);
        if (isNewUser) {
             setIsNewParticipantModalOpen(true);
             setSelectedParticipantId('');
        } else {
             setSelectedParticipantId(pId);
        }
        setViewMode('entry');
        setIsEditing(false);
        setIsSetupModalOpen(isNewUser ? false : true);
        if(pId && !isNewUser) setIsSetupModalOpen(false); 
        setAnswers(initializeAnswers(questionsForEntry));
        setManualScores(initializeManualScores(questionsForEntry)); 
        setSubmissionResult(null);
    };

    // Saves the chosen module on the participant (imci_sub_type), so they appear in the right list.
    const handleAssignModule = async (participant, module) => {
        if (!onSaveParticipant || !participant || !EMONC_TEST_MODULES.includes(module)) return;
        try {
            const name = subCourseNameForModule(course, participant.group, module);
            await onSaveParticipant({ ...participant, imci_sub_type: name }, null);
            setLocalParticipants(prev => prev.map(p => (p.id === participant.id ? { ...p, imci_sub_type: name } : p)));
        } catch (e) {
            console.error(e);
            notify(t('course_tests.tests.assign_module_failed', 'Could not save the module for this participant. Please try again.'));
        }
    };

    const handleDashboardDelete = async (pId, type, module = null) => {
        if (!await confirmDialog(t('course_tests.tests.confirm_delete_label', 'Are you sure you want to delete the {{label}} result?', { label: formatTestLabel(type, module, t) }))) return;
        try {
            const record = findParticipantTest(participantTests, pId, type, module, courseType);
            await deleteParticipantTest(course.id, pId, record?.testType || getStoredTestType(type, module));
            const refreshPayload = { participantId: pId, deleted: true };
            if (onSaveTest) await onSaveTest(refreshPayload); else onSave(refreshPayload);
        } catch (err) {
            notify(t('course_tests.tests.delete_failed', 'Failed to delete: {{message}}', { message: err.message }));
        }
    };

    useEffect(() => {
        if (!isEditing) {
            setAnswers(initializeAnswers(testQuestions));
        }
        setError('');
        setSubmissionResult(null); 
    }, [selectedParticipantId, testType, testQuestions, isEditing]); 

    useEffect(() => {
        setIsParticipantInfoSaved(false); 
        setParticipantNameForDisplay(''); 
        setNewParticipantName(''); setNewNameEn(''); setNewNameAr(''); 
        setNewParticipantPhone(''); 
        setNewParticipantState((!isFederal && courseStates.length === 1 && !isFederalValue(courseStates[0])) ? courseStates[0] : ''); 
        setNewParticipantLocality((!isFederal && courseLocalities.length === 1 && !isFederalValue(courseLocalities[0])) ? courseLocalities[0] : ''); 
        setNewParticipantCenter(''); 
        setNewParticipantDepartment('');
        setNewParticipantAffiliation('facility');
        setNewParticipantProgram('');
        setSelectedFacilityId(null); 
        setFacilitiesInLocality([]); 
        setNewParticipantGroup('Group A'); 
        setNewParticipantJob(''); 
        setNewParticipantJobOther('');
    }, [testType, isPublicView, courseStates, courseLocalities, isFederal]); 

    useEffect(() => {
        const fetchFacilities = async () => {
            setError('');
            if (newParticipantState && newParticipantLocality && !isIccm && !isProgramManagement) {
                setIsLoadingFacilities(true);
                try {
                    const facilities = await listHealthFacilities({ state: newParticipantState, locality: newParticipantLocality }, 'server');
                    setFacilitiesInLocality(facilities);
                } catch (err) { setError(t('course_tests.tests.load_facilities_failed', 'Failed to load health facilities.')); setFacilitiesInLocality([]); } finally { setIsLoadingFacilities(false); }
            } else { setFacilitiesInLocality([]); setIsLoadingFacilities(false); }
        };
        if (isNewParticipantModalOpen) fetchFacilities();
    }, [newParticipantState, newParticipantLocality, isIccm, isProgramManagement, isNewParticipantModalOpen, t]);

    useEffect(() => {
        if (selectedParticipantId && selectedParticipantId !== 'addNew') {
            const participant = localParticipants.find(p => p.id === selectedParticipantId);
            if (participant) setParticipantNameForDisplay(participant.name);
        }
    }, [selectedParticipantId, localParticipants]);

    const handleSetupGroupChange = (e) => {
        setSelectedSetupGroup(e.target.value);
        setSelectedParticipantId(''); 
    };

    const handleParticipantSelectChange = (e) => {
        const val = e.target.value;
        if (val === 'addNew') {
            setIsNewParticipantModalOpen(true);
            setSelectedParticipantId(''); 
        } else {
            setSelectedParticipantId(val);
        }
    };

    const handleRadioChange = (questionId, answerId) => {
        setAnswers(prev => ({ ...prev, [questionId]: answerId }));
    };

    const handleTextChange = (questionId, lineIndex, textValue) => {
        setAnswers(prev => ({ ...prev, [questionId]: prev[questionId].map((item, i) => (i === lineIndex ? textValue : item)) }));
    };

    const handleLineScoreChange = (questionId, lineIndex, score) => {
        setManualScores(prev => {
            const currentScores = prev[questionId] ? [...prev[questionId]] : Array(testQuestions.find(q=>q.id === questionId).lines).fill(0);
            currentScores[lineIndex] = score;
            return { ...prev, [questionId]: currentScores };
        });
    };

    const handleFacilitySelect = (facility) => {
        setError('');
        setSelectedFacilityId(facility.id);
        setNewParticipantCenter(facility.name); 
    };
    
    const facilityOptionsForSelect = useMemo(() => {
        if (isIccm || isProgramManagement) return [];
        const options = (facilitiesInLocality || []).map(f => ({ id: f.id, name: f['اسم_المؤسسة'] }));
        return options;
    }, [facilitiesInLocality, isIccm, isProgramManagement]);

    const handleSaveParticipantInfo = async () => {
        if (!onSaveParticipant) { setError(t('course_tests.tests.no_save_function', 'Participant saving function is not provided.')); return; }
        setError(''); setIsSaving(true);
        try {
            const finalJobTitle = newParticipantJob === 'Other' ? newParticipantJobOther : newParticipantJob;
            const centerNameLabel = isIccm ? t('course_tests.tests.village_name', 'Village Name') : (isProgramManagement ? t('course_tests.tests.department', 'Department') : t('course_tests.tests.facility_name', 'Facility Name'));
            
            if (!isProgramManagement && !newParticipantState) throw new Error(t('course_tests.tests.errors.state_required', 'State is required.'));
            if (!isProgramManagement && !newParticipantLocality) throw new Error(t('course_tests.tests.errors.locality_required', 'Locality is required.'));
            const fromProgram = !isIccm && !isProgramManagement && newParticipantAffiliation === 'program';
            if (fromProgram && !newParticipantProgram.trim()) throw new Error(t('course_tests.tests.errors.program_required', 'Program name is required.'));
            if (!isProgramManagement && !fromProgram && !newParticipantCenter.trim()) throw new Error(t('course_tests.tests.errors.field_required', '{{field}} is required.', { field: centerNameLabel }));
            if (isProgramManagement && !newParticipantDepartment.trim()) throw new Error(t('course_tests.tests.errors.department_required', 'Department is required.'));
            
            if (!newParticipantName.trim()) throw new Error(t('course_tests.tests.errors.name_required', 'Participant Name is required.'));
            if (!finalJobTitle) throw new Error(t('course_tests.tests.errors.job_required', 'Job Title is required.'));
            if (!newParticipantPhone.trim()) throw new Error(t('course_tests.tests.errors.phone_required', 'Phone Number is required.'));
            
            // A programme participant has no facility: nothing is added to any
            // facility's staff list for them.
            const place = participantPlace({
                programManaged: isProgramManagement, fromProgram,
                centerName: newParticipantCenter, programName: newParticipantProgram,
                facilityId: (isIccm || (selectedFacilityId && selectedFacilityId.startsWith('pending_'))) ? null : selectedFacilityId,
            });
            const printedNames = { name: newParticipantName.trim(), nameEn: newNameEn.trim(), nameAr: newNameAr.trim() };
            const participantPayload = {
                name: newParticipantName.trim(),
                nameEn: participantNameOnly(printedNames, 'en'),
                nameAr: participantNameOnly(printedNames, 'ar'),
                phone: newParticipantPhone.trim(),
                job_title: finalJobTitle,
                group: newParticipantGroup,
                state: isProgramManagement ? course.state : newParticipantState, 
                locality: isProgramManagement ? course.locality : newParticipantLocality, 
                center_name: place.center_name,
                program: place.program,
                department: isProgramManagement ? newParticipantDepartment.trim() : null,
                courseId: course.id,
                // EmONC: remember which module this participant takes, so they are listed under it.
                ...(currentModule && isEmoncCourseType(courseType) ? { imci_sub_type: subCourseNameForModule(course, newParticipantGroup, currentModule) } : {}),
                facilityId: place.facilityId,
                ...(isIccm && { trained_before: false, last_imci_training: null, nearest_health_facility: null, hours_to_facility: null })
            };

            const isImnci = course.course_type === 'IMNCI';
            const isEenc = course.course_type === 'EENC';
            const isEtat = course.course_type === 'ETAT';
            const isSsnc = course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn';
            const isIpc = course.course_type === 'IPC';

            let facilityUpdatePayload = null;

            if (!fromProgram && (isImnci || isEenc || isEtat || isSsnc || isIpc) && selectedFacilityId && !selectedFacilityId.startsWith('pending_')) {
                const selectedFacilityObj = facilitiesInLocality.find(f => f.id === selectedFacilityId);
                
                if (selectedFacilityObj) {
                    const staffField = isEtat ? 'critical_staff' 
                                     : (isSsnc || isIpc) ? 'neonatal_staff' 
                                     : isEenc ? 'eenc_staff' 
                                     : 'imnci_staff';

                    const staffMemberData = { 
                        name: newParticipantName.trim(), 
                        job_title: finalJobTitle, 
                        phone: newParticipantPhone.trim(), 
                        is_trained: 'Yes', 
                        training_date: course.start_date || '' 
                    };
                    
                    let existingStaff = [];
                    try {
                        existingStaff = selectedFacilityObj[staffField] ? (typeof selectedFacilityObj[staffField] === 'string' ? JSON.parse(selectedFacilityObj[staffField]) : JSON.parse(JSON.stringify(selectedFacilityObj[staffField]))) : [];
                        if (!Array.isArray(existingStaff)) existingStaff = [];
                    } catch (e) { existingStaff = []; }

                    let updatedStaffList = [...existingStaff];
                    const existingIndex = updatedStaffList.findIndex(staff => staff.name === staffMemberData.name || (staff.phone && staff.phone === staffMemberData.phone));
                    
                    if (existingIndex > -1) updatedStaffList[existingIndex] = staffMemberData; 
                    else updatedStaffList.push(staffMemberData);

                    const baseFacilityPayload = isImnci ? {
                        'هل_المؤسسة_تعمل': 'Yes', 
                        'وجود_العلاج_المتكامل_لامراض_الطفولة': 'Yes'
                    } : {};

                    facilityUpdatePayload = { 
                        ...selectedFacilityObj, 
                        ...baseFacilityPayload, 
                        id: selectedFacilityObj.id, 
                        date_of_visit: new Date().toISOString().split('T')[0], 
                        [staffField]: updatedStaffList 
                    };
                }
            }

            const savedData = await onSaveParticipant(participantPayload, facilityUpdatePayload);
            
            const safeParticipantForState = {
                ...participantPayload,
                id: savedData?.id || savedData 
            };
            
            if (!safeParticipantForState.id) throw new Error(t('course_tests.tests.errors.no_id', 'Participant saved, but no ID was returned. Please refresh.'));

            setLocalParticipants(prev => [...prev, safeParticipantForState]);
            setSelectedParticipantId(safeParticipantForState.id); 
            setParticipantNameForDisplay(safeParticipantForState.name); 
            
            setAnswers(initializeAnswers(testQuestions));
            if (!testType) setTestType('pre-test'); 
            
            setIsParticipantInfoSaved(true); 
            setIsNewParticipantModalOpen(false);
            setShowParticipantSuccessModal(true);
        } catch (err) { setError(t('course_tests.tests.errors.save_participant_failed', 'Failed to save participant: {{message}}', { message: err.message })); } finally { setIsSaving(false); }
    };

    const handleEditTest = () => {
        const resultToEdit = existingResults[testType];
        if (resultToEdit) {
            setAnswers(resultToEdit.answers || initializeAnswers(testQuestions));
            setManualScores(initializeManualScores(getQuestionsForModule(currentModule, resultToEdit.answers), resultToEdit.manualScores));
            setIsEditing(true);
            setSubmissionResult(null); 
        }
    };

    const handleDeleteTest = async () => {
        if (!await confirmDialog(t('course_tests.tests.confirm_delete_record', 'Are you sure you want to delete this test record?'))) return;
        setIsSaving(true);
        try {
            const storedType = existingResults[testType]?.testType || getStoredTestType(testType, currentModule);
            await deleteParticipantTest(course.id, selectedParticipantId, storedType);
            const refreshPayload = { participantId: selectedParticipantId, deleted: true };
            if (onSaveTest) await onSaveTest(refreshPayload); else onSave(refreshPayload);
            
            setViewMode('dashboard');
            setIsEditing(false);
            setSubmissionResult(null);
            setSelectedParticipantId('');
        } catch (err) { setError(t('course_tests.tests.errors.delete_test_failed', 'Failed to delete test: {{message}}', { message: err.message })); } finally { setIsSaving(false); }
    };

    const handleSubmit = async () => {
        setError('');
        if (!selectedParticipantId) { setError(t('course_tests.tests.errors.select_participant_first', 'A participant must be selected or saved before submitting the test.')); return; }
        
        const mcQuestions = testQuestions.filter(q => q.type === 'mc');
        const unanswered = mcQuestions.filter(q => !answers[q.id]);
        
        if (isPublicView && unanswered.length > 0) { setError(t('course_tests.tests.errors.answer_all_mc', 'Please answer all multiple-choice questions.')); return; }
        
        setIsSaving(true);
        try {
            const scorableQuestions = testQuestions.filter(q => q.type === 'mc');
            let correctMCQ = 0;
            scorableQuestions.forEach(q => { if (answers[q.id] === q.correctAnswer) correctMCQ++; });
            
            let manualTotal = 0;
            let openQuestionsTotalLines = 0;
            
            const openQuestions = testQuestions.filter(q => q.type === 'open');
            openQuestions.forEach(q => {
                openQuestionsTotalLines += q.lines;
                
                const qScores = manualScores[q.id];
                if (Array.isArray(qScores)) {
                    manualTotal += qScores.reduce((acc, curr) => acc + (parseFloat(curr) || 0), 0);
                }
            });

            const mcqTotal = scorableQuestions.length;
            const total = mcqTotal + openQuestionsTotalLines; 
            const finalScore = correctMCQ + manualTotal;
            const percentage = total > 0 ? (finalScore / total) * 100 : 0;
            const mcqPercentage = mcqTotal > 0 ? (correctMCQ / mcqTotal) * 100 : 0;

            const existingResult = existingResults[testType];
            const isGradedStatus = (isEditing && canManageTests) || (existingResult && existingResult.isGraded) ? true : false;

            // EmONC: each module is saved in its own slot ('pre-test' = Newborn, 'pre-test-maternal' = Maternal).
            // When editing, keep writing to the record's original slot.
            const storedTestType = existingResult?.testType || getStoredTestType(testType, currentModule);

            // Older records were all saved as plain 'pre-test'/'post-test'. If that slot is still
            // occupied by the OTHER module's answers, move that record to its own slot first so
            // this submission does not overwrite it.
            if (!existingResult && currentModule && onSaveTest) {
                const occupying = (participantTests || []).find(t => t.participantId === selectedParticipantId && t.testType === storedTestType);
                const occupyingModule = isSsnbCourseType(courseType) ? getSsnbRecordModule(occupying) : getTestRecordModule(occupying, courseType);
                if (occupying && occupyingModule && occupyingModule !== currentModule) {
                    const { id: _ignoredId, ...occupyingData } = occupying;
                    await onSaveTest({
                        ...occupyingData,
                        testType: getStoredTestType(testType, occupyingModule),
                        baseTestType: testType,
                        module: occupyingModule,
                        participantScoreField: testType === 'post-test' ? 'post_test_score' : 'pre_test_score'
                    });
                }
            }

            const payload = {
                participantId: selectedParticipantId, 
                participantName: participantNameForDisplay, 
                courseId: course.id,
                courseType: course.course_type,
                testType: storedTestType,
                baseTestType: testType,
                // Participant profile box for this result (one module per participant): Pre-Test or Post-Test.
                participantScoreField: testType === 'post-test' ? 'post_test_score' : 'pre_test_score',
                ...(currentModule ? { module: currentModule } : {}),
                answers: answers, 
                manualScores: manualScores,
                score: finalScore,
                total: total,
                percentage: percentage,
                mcqScore: correctMCQ,
                mcqTotal: mcqTotal,
                mcqPercentage: mcqPercentage,
                hasOpenQuestions: openQuestionsTotalLines > 0,
                isGraded: isGradedStatus,
                ...(testSections ? { sectionScores: computeSectionScores(testSections, answers, manualScores) } : {}),
                submittedAt: new Date().toISOString()
            };

            if (onSaveTest) await onSaveTest(payload); else await new Promise(resolve => setTimeout(resolve, 1000));
            setLastSubmissionStats(payload);
            setShowTestSubmitSuccessModal(true);
            setIsEditing(false); 
        } catch (err) { setError(t('course_tests.tests.errors.save_test_failed', 'Failed to save test: {{message}}', { message: err.message })); } finally { setIsSaving(false); }
    };

    const handleBackToDashboard = () => {
        if(isPublicView) {
            setIsSetupModalOpen(true);
            setTestType(presetTestType || ''); 
            setSelectedParticipantId('');
        } else {
            setViewMode('dashboard');
            setIsTestTypePresetByFlow(false);
            setIsEditing(false);
            setSubmissionResult(null);
            setSelectedParticipantId('');
        }
    };

    if (viewMode === 'dashboard' && !isPublicView) {
        return (
            <Card style={{ direction: 'ltr', textAlign: 'left' }}>
                <div className="p-6">
                    {canManageTests && (
                        <EencResultCorrection
                            course={course}
                            participants={sortedParticipants}
                            participantTests={participantTests}
                            onSaveTest={onSaveTest}
                            onSaveParticipant={onSaveParticipant}
                        />
                    )}
                    <TestScoresDashboard 
                        courseId={course.id}
                        courseType={courseType}
                        course={course}
                        modules={separatelyStoredModules.length ? separatelyStoredModules : [null]}
                        participants={sortedParticipants}
                        participantTests={participantTests}
                        canManageTests={canManageTests}
                        onOpenEntry={handleDashboardAdd}
                        onEdit={handleDashboardEdit}
                        onDelete={handleDashboardDelete}
                        onAssignModule={handleAssignModule}
                        onScoreFieldsRepaired={(fixes) => {
                            const byId = new Map(fixes.map(f => [f.participantId, f.fields]));
                            setLocalParticipants(prev => prev.map(p => {
                                const fields = byId.get(p.id);
                                if (!fields) return p;
                                const updated = { ...p };
                                Object.entries(fields).forEach(([key, value]) => {
                                    if (value === null || value === undefined) delete updated[key];
                                    else updated[key] = value;
                                });
                                return updated;
                            }));
                        }}
                    />
                    <div className="mt-4 border-t pt-4">
                        <Button variant="secondary" onClick={onCancel}>{t('course_tests.tests.back_to_course', 'Back to Course')}</Button>
                    </div>
                </div>
            </Card>
        );
    }

    if (submissionResult) {
        return (
            <TestResultScreen
                participantName={submissionResult.participantName}
                testType={formatTestLabel(submissionResult.testType, submissionResult.module || null, t)}
                sectionScores={submissionResult.sectionScores || null}
                score={submissionResult.score}
                total={submissionResult.total}
                percentage={submissionResult.percentage}
                onBack={handleBackToDashboard}
                canManageTests={canManageTests}
                onEdit={() => { setSubmissionResult(null); setIsEditing(true); }}
                onDelete={handleDeleteTest}
                resultData={submissionResult}
            />
        );
    }
    
    const existingTestResult = existingResults[testType];
    if (!isSetupModalOpen && existingTestResult && !isNewParticipantModalOpen && !isEditing && viewMode === 'entry') {
        const participantName = localParticipants.find(p => p.id === existingTestResult.participantId)?.name || t('course_tests.tests.table.participant', 'Participant');
        return (
            <TestResultScreen
                participantName={participantName}
                testType={formatTestLabel(existingTestResult.testType, currentModule, t)}
                sectionScores={alignSectionScores(testSections, existingTestResult.sectionScores) || (testSections && existingTestResult.answers ? computeSectionScores(testSections, existingTestResult.answers, existingTestResult.manualScores) : null)}
                score={existingTestResult.score}
                total={existingTestResult.total}
                percentage={existingTestResult.percentage}
                onBack={handleBackToDashboard}
                canManageTests={canManageTests}
                onEdit={handleEditTest}
                onDelete={handleDeleteTest}
                isExistingResult={true} 
                resultData={existingTestResult}
            />
        );
    }

    const renderQuestion = (q) => (
            <div key={q.id} dir={isArabicText(questionText(q)) ? 'rtl' : 'ltr'} style={{ textAlign: isArabicText(questionText(q)) ? 'right' : 'left' }} className={`p-4 border rounded-md shadow-sm ${isEditing && canManageTests && q.type === 'open' ? 'bg-blue-50/30 border-blue-200' : 'bg-white'}`}>
                
                <div className="flex justify-between items-start mb-3">
                    <label className="block text-base font-semibold text-gray-800 w-3/4">{q.text}</label>
                    
                    {canManageTests && isEditing && q.type === 'mc' && (
                        <div className={`px-2 py-1 rounded text-xs font-bold border ${answers[q.id] === q.correctAnswer ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                            {answers[q.id] === q.correctAnswer ? t('course_tests.tests.correct_plus1', 'Correct (+1)') : t('course_tests.tests.incorrect_zero', 'Incorrect (0)')}
                        </div>
                    )}
                </div>

                {q.imageSrc && <div className="my-3"><img src={q.imageSrc} alt={t('course_tests.tests.question_image_alt', 'Visual')} className="max-w-full h-auto rounded-lg border border-gray-200" /></div>}
                
                {q.type === 'mc' && (<div className="flex flex-col gap-2 mt-2">{q.options.map(opt => (<label key={opt.id} className="flex items-center gap-3 p-2 rounded hover:bg-sky-50 cursor-pointer"><input type="radio" name={q.id} value={opt.id} checked={answers[q.id] === opt.id} onChange={() => handleRadioChange(q.id, opt.id)} className="w-4 h-4" /><span className="text-sm text-gray-700">{opt.text}</span></label>))}</div>)}
                
                {q.type === 'open' && (
                    <div className="flex flex-col gap-3 mt-2">
                        {Array.from({ length: q.lines }).map((_, index) => {
                            const isGradingMode = canManageTests && isEditing;
                            const currentScore = manualScores[q.id]?.[index] || 0; 

                            return (
                                <div key={index} className="flex items-center gap-2 w-full">
                                    <div className="flex-1 relative">
                                        <Input 
                                            type="text" 
                                            placeholder={t('course_tests.tests.answer_line', 'Answer line {{n}}...', { n: index + 1 })} 
                                            value={answers[q.id]?.[index] || ''} 
                                            onChange={(e) => handleTextChange(q.id, index, e.target.value)} 
                                            className={`w-full transition-colors ${isGradingMode ? (currentScore === 1 ? 'border-green-400 bg-green-50/10' : 'border-red-300 bg-red-50/10') : ''}`}
                                            style={{ width: '100%' }}
                                        />
                                    </div>

                                    {isGradingMode && (
                                        <div className="flex gap-1 shrink-0 ms-2">
                                            <button
                                                type="button"
                                                onClick={() => handleLineScoreChange(q.id, index, 1)}
                                                className={`p-1.5 rounded-full border transition-all ${currentScore === 1 ? 'bg-green-100 border-green-500 text-green-600 ring-2 ring-green-200' : 'bg-white border-gray-200 text-gray-300 hover:border-green-300 hover:text-green-400'}`}
                                                title={t('course_tests.tests.mark_correct', 'Mark Correct (+1)')}
                                            >
                                                <Check size={16} strokeWidth={3} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleLineScoreChange(q.id, index, 0)}
                                                className={`p-1.5 rounded-full border transition-all ${currentScore === 0 ? 'bg-red-100 border-red-500 text-red-600 ring-2 ring-red-200' : 'bg-white border-gray-200 text-gray-300 hover:border-red-300 hover:text-red-400'}`}
                                                title={t('course_tests.tests.mark_incorrect', 'Mark Incorrect (0)')}
                                            >
                                                <X size={16} strokeWidth={3} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
                {q.type === 'unsupported' && (<div className="p-3 text-sm text-gray-500 bg-gray-100 rounded-md">{t('course_tests.tests.unsupported_question', 'Unsupported question type.')}</div>)}
            </div>
    );

    const isArabicTest = isArabicQuestionSet(testQuestions);
    if (testQuestions.length === 0) return <Card><div className="p-6">{t('course_tests.tests.no_questions', 'No questions')}</div></Card>;
    const centerNameLabel = isIccm ? t('course_tests.tests.village_name', 'Village Name') : t('course_tests.tests.facility_name', 'Facility Name');
    const showQuestions = !isSetupModalOpen; 
    const submitDisabled = isSaving || !showQuestions;

    return (
        <Card style={{ direction: 'ltr', textAlign: 'left' }}>
            <Modal isOpen={isSetupModalOpen && !isNewParticipantModalOpen && viewMode === 'entry'} onClose={handleBackToDashboard} title={t('course_tests.tests.select_test_details', 'Select Test Details')} size="lg">
                <CardBody className="p-6" style={{ direction: 'ltr', textAlign: 'left' }}>
                    <div className="grid gap-6">
                        
                        {/* Values already defined by the shared link are shown read-only, not as dropdowns */}
                        {((isPublicView && effectiveLockedModule && (isEmoncCourseType(courseType) || isSsnbCourseType(courseType))) || selectedParticipantModule || isTestTypeLocked) && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {((isPublicView && effectiveLockedModule && (isEmoncCourseType(courseType) || isSsnbCourseType(courseType))) || selectedParticipantModule) && (
                                    <div className="border-2 border-sky-200 bg-sky-50 rounded-lg px-4 py-3">
                                        <div className="text-xs font-bold text-sky-700">
                                            {selectedParticipantModule && !(isPublicView && effectiveLockedModule) ? t('course_tests.tests.module_from_group', 'Module (from participant\'s group)') : t('course_tests.tests.table.module', 'Module')}
                                        </div>
                                        <div className="font-semibold text-gray-800">
                                            {isEmoncCourseType(courseType)
                                                ? moduleFullLabel(activeEmoncModule, t)
                                                : ssnbModuleLabel(ssnbSubCourse, t)}
                                        </div>
                                    </div>
                                )}
                                {isTestTypeLocked && (
                                    <div className="border-2 border-indigo-200 bg-indigo-50 rounded-lg px-4 py-3">
                                        <div className="text-xs font-bold text-indigo-700">{t('course_tests.tests.test_type', 'Test Type')}</div>
                                        <div className="font-semibold text-gray-800">{testType === 'post-test' ? t('course_tests.tests.post_test', 'Post-Test') : t('course_tests.tests.pre_test', 'Pre-Test')}</div>
                                    </div>
                                )}
                            </div>
                        )}

                        {(course?.course_type === 'EmONC' || course?.course_type === 'EENC') && !(isPublicView && effectiveLockedModule) && !selectedParticipantModule && (
                            <FormGroup label={t('course_tests.tests.select_emonc_module', 'Select EmONC Module')}>
                                <Select 
                                    value={emoncSubCourse} 
                                    onChange={(e) => setEmoncSubCourse(e.target.value)}
                                >
                                    <option value="Emergency Newborn Care">{moduleFullLabel('Emergency Newborn Care', t)}</option>
                                    <option value="Emergency Maternal Care">{moduleFullLabel('Emergency Maternal Care', t)}</option>
                                </Select>
                            </FormGroup>
                        )}

                        {(course?.course_type === 'Small & Sick Newborn' || course?.course_type === 'SSNC') && !(isPublicView && effectiveLockedModule) && (
                            <FormGroup label={t('course_tests.tests.select_ssnb_module', 'Select Small & Sick Newborn Module')}>
                                <Select 
                                    value={ssnbSubCourse} 
                                    onChange={(e) => setSsnbSubCourse(e.target.value)}
                                >
                                    <option value="Portable warmer training">{ssnbModuleLabel('Portable warmer training', t)}</option>
                                    <option value="CPAP training">{ssnbModuleLabel('CPAP training', t)}</option>
                                    <option value="Kangaroo mother Care">{ssnbModuleLabel('Kangaroo mother Care', t)}</option>
                                    <option value="Sepsis surveillance and management">{ssnbModuleLabel('Sepsis surveillance and management', t)}</option>
                                </Select>
                            </FormGroup>
                        )}
                        
                        {!isTestTypeLocked && (
                            <FormGroup label={t('course_tests.tests.select_test_type', 'Select Test Type')}>
                                <Select 
                                    value={testType} 
                                    onChange={(e) => setTestType(e.target.value)}
                                >
                                    <option value="">{t('course_tests.tests.select_test_type_option', '-- Select Test Type --')}</option>
                                    <option value="pre-test">{t('course_tests.tests.pre_test', 'Pre-Test')}</option>
                                    <option value="post-test">{t('course_tests.tests.post_test', 'Post-Test')}</option>
                                </Select>
                            </FormGroup>
                        )}

                        {((isPublicView && testType) || !isPublicView) && (
                            <>
                                <FormGroup label={t('course_tests.tests.select_group_optional', 'Select Group (Optional)')}>
                                    <Select value={selectedSetupGroup} onChange={handleSetupGroupChange}>
                                        <option value="">{t('course_tests.tests.all_groups_option', '-- All Groups --')}</option>
                                        {setupGroups.map(group => <option key={group} value={group}>{group}</option>)}
                                    </Select>
                                </FormGroup>

                                <FormGroup label={setupModule
                                    ? t('course_tests.tests.select_participant_module', 'Select Participant ({{module}} test only)', { module: moduleShortLabel(setupModule, t) })
                                    : t('course_tests.tests.select_participant', 'Select Participant')}>
                                    <Select value={selectedParticipantId} onChange={handleParticipantSelectChange}>
                                        <option value="">{t('course_tests.tests.select_participant_option', '-- Select a Participant --')}</option>
                                        {onSaveParticipant && testType === 'pre-test' && (
                                            <option value="addNew" className="font-bold text-sky-600">
                                                {t('course_tests.tests.register_new_participant_option', '+ Register New Participant')}
                                            </option>
                                        )}
                                        {filteredSetupParticipants.map(p => (
                                            <option key={p.id} value={p.id}>{p.name} ({p.group}){isPracticeParticipant(p) ? ` · ${t('course_tests.tests.practice', 'Practice')}` : ''}</option>
                                        ))}
                                    </Select>
                                </FormGroup>
                            </>
                        )}
                    </div>
                </CardBody>
                <CardFooter className="p-4 border-t flex justify-end gap-3" style={{ direction: 'ltr' }}>
                    <Button variant="secondary" onClick={handleBackToDashboard}>{t('course_tests.tests.cancel', 'Cancel')}</Button>
                    <Button onClick={() => setIsSetupModalOpen(false)} disabled={!testType || !selectedParticipantId}>{t('course_tests.tests.start', 'Start')}</Button>
                </CardFooter>
            </Modal>

            <Modal isOpen={isNewParticipantModalOpen} onClose={() => setIsNewParticipantModalOpen(false)} title={t('course_tests.tests.register_new_participant', 'Register New Participant')} size="2xl">
                 <div className="p-4 border-b" style={{ direction: 'ltr', textAlign: 'left' }}>
                     <h3 className="text-lg font-medium">{t('course_tests.tests.new_participant_info', 'New Participant Information')}</h3>
                     <p className="text-sm text-gray-500">{t('course_tests.tests.fill_details', 'Please fill out the details below.')}</p>
                     {isFederal && (
                         <p className="mt-1 text-sm text-sky-700">
                             {t('course_tests.tests.federal_note', 'Federal-level course — participants can be registered from any state.')}
                         </p>
                     )}
                 </div>
                 <CardBody className="p-6 max-h-[70vh] overflow-y-auto" style={{ direction: 'ltr', textAlign: 'left' }}>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            
                            {!isProgramManagement && (
                                <>
                                    <FormGroup label={t('course_tests.tests.state', 'State')}>
                                        <Select value={newParticipantState} disabled={!isFederal && selectableStates.length === 1} onChange={(e) => {
                                            setNewParticipantState(e.target.value); 
                                            setNewParticipantLocality(''); 
                                            setNewParticipantCenter(''); 
                                            setSelectedFacilityId(null); 
                                            setFacilitiesInLocality([]); 
                                        }}>
                                            <option value="">{t('course_tests.tests.select_state_option', '— Select State —')}</option>
                                            {selectableStates.map(s => <option key={s} value={s}>{s}</option>)}
                                        </Select>
                                    </FormGroup>

                                    <FormGroup label={t('course_tests.tests.locality', 'Locality')}>
                                        <Select value={newParticipantLocality} disabled={!newParticipantState} onChange={(e) => { 
                                            setNewParticipantLocality(e.target.value); 
                                            setNewParticipantCenter(''); 
                                            setSelectedFacilityId(null); 
                                        }}>
                                            <option value="">{t('course_tests.tests.select_locality_option', '— Select Locality —')}</option>
                                            {selectableLocalities.map(l => (
                                                <option key={l.en} value={l.en}>{l.en}</option>
                                            ))}
                                        </Select>
                                    </FormGroup>
                                    
                                    <FormGroup label={t('course_tests.tests.table.group', 'Group')}>
                                        <Select value={newParticipantGroup} onChange={(e) => setNewParticipantGroup(e.target.value)}><option>Group A</option><option>Group B</option><option>Group C</option><option>Group D</option></Select>
                                    </FormGroup>
                                </>
                            )}
                            
                            {isProgramManagement ? (
                                <FormGroup label={t('course_tests.tests.department', 'Department')}>
                                    <Input value={newParticipantDepartment} onChange={(e) => setNewParticipantDepartment(e.target.value)} placeholder={t('course_tests.tests.enter_department', 'Enter department name')} />
                                </FormGroup>
                            ) : isIccm ? (
                                <FormGroup label={centerNameLabel}>
                                    <Input value={newParticipantCenter} onChange={(e) => setNewParticipantCenter(e.target.value)} placeholder={t('course_tests.tests.enter_field', 'Enter {{field}}', { field: centerNameLabel })} disabled={!newParticipantLocality} />
                                </FormGroup>
                            ) : (
                                <>
                                <FormGroup label={t('course_tests.tests.participant_from', 'Participant from')}>
                                    <Select value={newParticipantAffiliation} onChange={(e) => {
                                        const v = e.target.value;
                                        setNewParticipantAffiliation(v);
                                        if (v === 'program') { setNewParticipantCenter(''); setSelectedFacilityId(null); }
                                    }}>
                                        <option value="facility">{t('course_tests.tests.from_facility', 'Health facility')}</option>
                                        <option value="program">{t('course_tests.tests.from_program', 'A programme (e.g. National Child Health Program)')}</option>
                                    </Select>
                                </FormGroup>
                                {newParticipantAffiliation === 'program' ? (
                                <FormGroup label={t('course_tests.tests.program_name', 'Program name')}>
                                    <Input value={newParticipantProgram} onChange={(e) => setNewParticipantProgram(e.target.value)} placeholder={t('course_tests.tests.program_placeholder', 'e.g. National Child Health Program')} list="test-program-suggestions" />
                                    <datalist id="test-program-suggestions"><option value="National Child Health Program" /></datalist>
                                </FormGroup>
                                ) : (
                                <FormGroup label={centerNameLabel}>
                                    <div 
                                        onClick={() => {
                                            if (!isLoadingFacilities && newParticipantLocality) {
                                                setIsFacilitySelectorOpen(true);
                                            }
                                        }}
                                        className={`
                                            w-full border rounded-md p-2 flex justify-between items-center bg-white 
                                            ${(!newParticipantLocality || isLoadingFacilities) ? 'bg-gray-100 cursor-not-allowed text-gray-500' : 'cursor-pointer hover:border-blue-400'}
                                        `}
                                    >
                                        <span className="truncate">
                                            {isLoadingFacilities 
                                                ? t('course_tests.tests.loading', 'Loading...') 
                                                : (!newParticipantLocality 
                                                    ? t('course_tests.tests.select_locality_first', 'Select Locality first') 
                                                    : (newParticipantCenter || t('course_tests.tests.click_to_search_facility', 'Click to search facility...'))
                                                )
                                            }
                                        </span>
                                        <Search size={16} className="text-gray-400 ms-2 shrink-0" aria-hidden="true" />
                                    </div>
                                </FormGroup>
                                )}
                                </>
                            )}

                            <FormGroup label={t('course_tests.tests.participant_name', 'Participant Name')}><Input value={newParticipantName} onChange={(e) => setNewParticipantName(e.target.value)} placeholder={t('course_tests.tests.enter_name', 'Enter name')} disabled={!isProgramManagement && !newParticipantLocality} /></FormGroup>
                            <div className="md:col-span-2"><NameLanguageFields name={newParticipantName} nameEn={newNameEn} nameAr={newNameAr} setNameEn={setNewNameEn} setNameAr={setNewNameAr} disabled={!isProgramManagement && !newParticipantLocality} L={(a, e) => (i18nLang === 'ar' ? a : e)} /></div>
                            <FormGroup label={t('course_tests.tests.phone_number', 'Phone Number')}><Input type="tel" value={newParticipantPhone} onChange={(e) => setNewParticipantPhone(e.target.value)} placeholder="0xxxxxxxxx" /></FormGroup>
                            <FormGroup label={t('course_tests.tests.job_title', 'Job Title')}><Select value={newParticipantJob} onChange={(e) => setNewParticipantJob(e.target.value)}><option value="">{t('course_tests.tests.select_job_option', '— Select Job —')}</option>{jobTitleOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}<option value="Other">{t('course_tests.tests.other', 'Other')}</option></Select></FormGroup>
                            {newParticipantJob === 'Other' && (<FormGroup label={t('course_tests.tests.specify_job_title', 'Specify Job Title')}><Input value={newParticipantJobOther} onChange={(e) => setNewParticipantJobOther(e.target.value)} placeholder={t('course_tests.tests.please_specify', 'Please specify')} /></FormGroup>)}
                        </div>
                 </CardBody>
                 <CardFooter className="p-4 border-t flex justify-end gap-3" style={{ direction: 'ltr' }}>
                     <Button variant="secondary" onClick={() => setIsNewParticipantModalOpen(false)} disabled={isSaving}>{t('course_tests.tests.cancel', 'Cancel')}</Button>
                     <Button onClick={handleSaveParticipantInfo} disabled={isSaving}>{isSaving ? <Spinner size="sm" /> : t('course_tests.tests.save_participant', 'Save Participant')}</Button>
                 </CardFooter>
            </Modal>

            <FacilitySelectionModal 
                isOpen={isFacilitySelectorOpen}
                onClose={() => setIsFacilitySelectorOpen(false)}
                options={facilityOptionsForSelect}
                onSelect={handleFacilitySelect}
            />

            <Modal isOpen={showParticipantSuccessModal} onClose={() => {}} title={t('course_tests.tests.registration_successful', 'Registration Successful')} size="sm">
                <div className="p-6 text-center" style={{ direction: 'ltr', textAlign: 'left' }}>
                    <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-green-100 mb-4">
                        <CheckCircle className="h-10 w-10 text-green-600" />
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2 text-center">{t('course_tests.tests.participant_registered', 'Participant Registered!')}</h3>
                    <p className="text-gray-500 mb-6 text-center">
                        {t('course_tests.tests.registered_message', '{{name}} has been successfully registered to the course.', { name: participantNameForDisplay })}
                    </p>
                    <Button 
                        className="w-full justify-center" 
                        onClick={() => {
                            setShowParticipantSuccessModal(false);
                            // EmONC from the dashboard: re-open setup so the module (Newborn / Maternal) can be chosen.
                            setIsSetupModalOpen(separatelyStoredModules.length > 0 && !isPublicView); 
                        }}
                    >
                        {t('course_tests.tests.start_pre_test', 'Start Pre-Test')}
                    </Button>
                </div>
            </Modal>

            <Modal isOpen={showTestSubmitSuccessModal} onClose={() => {}} title={t('course_tests.tests.test_submitted', 'Test Submitted')} size="sm">
                <div className="p-6 text-center" style={{ direction: 'ltr', textAlign: 'left' }}>
                    <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-green-100 mb-4">
                        <CheckCircle className="h-10 w-10 text-green-600" />
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2 text-center">{t('course_tests.tests.submission_successful', 'Submission Successful!')}</h3>
                    
                    {course.course_type !== 'ETAT' ? (
                        lastSubmissionStats && (
                            <div className="bg-gray-50 rounded-lg p-4 mb-6 text-center">
                                <p className="text-sm text-gray-500 mb-1">{t('course_tests.tests.score_achieved', 'Score Achieved')}</p>
                                {(() => {
                                    const showMcqOnly = lastSubmissionStats.hasOpenQuestions && !lastSubmissionStats.isGraded;
                                    const displayPercent = showMcqOnly ? lastSubmissionStats.mcqPercentage : lastSubmissionStats.percentage;
                                    const displayScore = showMcqOnly ? lastSubmissionStats.mcqScore : lastSubmissionStats.score;
                                    const displayTotal = showMcqOnly ? lastSubmissionStats.mcqTotal : lastSubmissionStats.total;

                                    return (
                                        <>
                                            <div className="text-3xl font-bold text-gray-800">
                                                {displayPercent.toFixed(1)}%
                                            </div>
                                            <p className="text-xs text-gray-500 mt-1">
                                                {t('course_tests.tests.out_of_total_points', '({{score}} out of {{total}} Total Points)', { score: displayScore, total: displayTotal })}
                                            </p>
                                            {showMcqOnly && (
                                                <p className="text-xs text-blue-600 mt-2 font-medium">
                                                    {t('course_tests.tests.mcq_only_short', '* Auto-graded MCQs only. Open questions pending review.')}
                                                </p>
                                            )}
                                            <SectionScoreBreakdown sectionScores={lastSubmissionStats.sectionScores} />
                                        </>
                                    );
                                })()}
                            </div>
                        )
                    ) : (
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-center">
                            <p className="text-sm text-blue-800">
                                {t('course_tests.tests.manual_grading_note', 'Your test has been submitted for manual grading. Your score will be available once reviewed by a facilitator.')}
                            </p>
                        </div>
                    )}
                    
                    <Button 
                        className="w-full justify-center" 
                        onClick={() => {
                            setShowTestSubmitSuccessModal(false);
                            if (course.course_type === 'ETAT') {
                                handleBackToDashboard();
                            } else {
                                setSubmissionResult(lastSubmissionStats); 
                            }
                        }}
                    >
                        {course.course_type === 'ETAT' ? t('course_tests.tests.return_to_dashboard', 'Return to Dashboard') : t('course_tests.tests.view_result_details', 'View Result Details')}
                    </Button>
                </div>
            </Modal>

            {!isSetupModalOpen && !submissionResult && (
                <div className="p-6" dir={isArabicTest ? 'rtl' : 'ltr'} style={{ direction: isArabicTest ? 'rtl' : 'ltr', textAlign: isArabicTest ? 'right' : 'left' }} data-pdf-root="">
                    <div className="flex flex-wrap justify-between items-start gap-4">
                        <PageHeader 
                            title={isEditing ? t('course_tests.tests.editing_label', 'Editing {{label}}', { label: testTypeLabel(testType, t) }) : t('course_tests.tests.enter_label', 'Enter {{label}}', { label: testTypeLabel(testType, t) })} 
                            subtitle={`${participantNameForDisplay || t('course_tests.tests.unknown_participant', 'Unknown Participant')} - ${testTitle}`} 
                            className="p-0 m-0" 
                        />
                        <div className="flex flex-wrap items-start gap-2">
                            <FormPdfButton
                                formName={`${testTypeLabel(testType, t)} - ${testTitle}`}
                                subtitle={participantNameForDisplay || ''} />
                        <div data-pdf-hide="">
                            <Button 
                                variant="secondary" 
                                onClick={() => { 
                                    const params = new URLSearchParams();
                                    params.set('type', testType);
                                    if (course?.course_type === 'EmONC' || course?.course_type === 'EENC') {
                                        params.set('module', activeEmoncModule);
                                    } else if (course?.course_type === 'Small & Sick Newborn' || course?.course_type === 'SSNC') {
                                        params.set('module', ssnbSubCourse);
                                    }
                                    const link = `${publicBaseUrl()}/public/test/course/${course.id}?${params.toString()}`;
                                    navigator.clipboard.writeText(link).then(() => notify(t('course_tests.tests.link_copied', 'Link copied!'))).catch(() => notify(t('course_tests.tests.copy_failed', 'Failed to copy.'))); 
                                }} 
                                title={t('course_tests.tests.copy_link', 'Copy link')}
                            >
                                {t('course_tests.tests.share_test_form', 'Share Test Form')}
                            </Button>
                        </div>
                        </div>
                    </div>

                    {testSections && (
                        <div className="mt-6 mb-2 p-5 bg-white border-2 border-gray-200 rounded-xl shadow-sm">
                            <h2 className="text-2xl md:text-3xl font-extrabold text-gray-800 tracking-wide text-center">
                                {t('course_tests.tests.module_heading', '{{module}} Module', { module: moduleFullLabel(activeEmoncModule, t) })}
                            </h2>
                            <p className="text-gray-600 font-medium mt-1 text-center">{t('course_tests.tests.separate_parts', 'This test has {{count}} separate parts. Please answer all questions in both parts.', { count: testSections.length })}</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                                {testSections.map(section => (
                                    <div key={section.key} className={`border-2 rounded-lg px-4 py-3 ${getSectionTheme(section.key).chip}`}>
                                        <div className="text-xs font-bold opacity-80">{t('course_tests.tests.part_n', 'Part {{part}}', { part: section.part })}</div>
                                        <div className="font-semibold">{sectionTitleLabel(section, t)}</div>
                                        <div className="text-xs opacity-80">{t('course_tests.tests.questions_range_count', 'Questions {{from}} – {{to}} ({{count}} questions)', { from: section.from, to: section.to, count: section.questions.length })}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {(course?.course_type === 'Small & Sick Newborn' || course?.course_type === 'SSNC') && (
                        <div className="mt-6 mb-2 text-center p-5 bg-sky-50 border-2 border-sky-300 rounded-xl shadow-sm">
                            <h2 className="text-3xl md:text-4xl font-extrabold text-sky-800 tracking-wide">
                                {t('course_tests.tests.part_heading', '{{module}} Part', { module: course?.course_type === 'Small & Sick Newborn' || course?.course_type === 'SSNC' ? ssnbModuleLabel(ssnbSubCourse, t) : emoncSubCourse })}
                            </h2>
                            <p className="text-sky-600 font-medium mt-1">{t('course_tests.tests.answer_module_questions', 'Please answer the questions below for this specific module.')}</p>
                        </div>
                    )}
                    
                    {error && <div className="p-3 my-4 rounded-md bg-red-50 border border-red-200 text-red-800 text-sm">{error}</div>}

                    {isEditing && canManageTests && (
                        <div className="bg-blue-50 border border-blue-200 text-blue-800 p-4 mb-6 rounded-md flex justify-between items-center mt-4">
                            <div className="font-semibold flex items-center gap-2">
                                <Edit size={20} />
                                <span>{t('course_tests.tests.grading_mode', 'Grading Mode Enabled')}</span>
                            </div>
                            <div className="text-sm">
                                {t('course_tests.tests.grading_help', 'Review answers and use the checks/crosses to grade open-ended questions.')}
                            </div>
                        </div>
                    )}

                    <hr className="my-6" />

                    <fieldset disabled={isSaving}>
                        <legend className="text-xl font-semibold mb-4 text-gray-800">{t('course_tests.tests.test_questions', 'Test Questions')}</legend>
                        {isEditing && !canManageTests && <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 p-3 mb-4 rounded-md font-semibold">{t('course_tests.tests.editing_existing', 'Editing existing {{type}} submission.', { type: testTypeLabel(testType, t) })}</div>}
                        
                        {testSections ? (
                            <div>
                                {testSections.map((section, idx) => {
                                    const theme = getSectionTheme(section.key);
                                    const answeredCount = section.questions.filter(q => q.type !== 'mc' || answers[q.id]).length;
                                    const liveScore = canManageTests && isEditing ? computeSectionScores([section], answers, manualScores)[0] : null;
                                    return (
                                        <React.Fragment key={section.key}>
                                            {idx > 0 && (
                                                <div className="flex items-center gap-3 my-10" aria-hidden="true">
                                                    <div className={`flex-1 border-t-4 border-dashed ${getSectionTheme(testSections[idx - 1].key).divider}`} />
                                                    <span className="text-xs font-bold text-gray-500 whitespace-nowrap">
                                                        {t('course_tests.tests.end_start_part', 'End of Part {{prev}} · Start of Part {{next}}', { prev: testSections[idx - 1].part, next: section.part })}
                                                    </span>
                                                    <div className={`flex-1 border-t-4 border-dashed ${theme.divider}`} />
                                                </div>
                                            )}
                                            <section className={`rounded-xl border-2 ${theme.wrapper} overflow-hidden shadow-sm`}>
                                                <div className={`${theme.header} text-white px-5 py-4 flex flex-wrap justify-between items-center gap-3`}>
                                                    <div>
                                                        <div className="text-xs font-bold opacity-90">
                                                            {t('course_tests.tests.part_of', 'Part {{part}} of {{count}}', { part: section.part, count: testSections.length })}
                                                        </div>
                                                        <h3 className="text-xl md:text-2xl font-extrabold leading-tight">{sectionTitleLabel(section, t)}</h3>
                                                    </div>
                                                    <div className="text-right">
                                                        <div className="text-sm font-semibold">{t('course_tests.tests.questions_range', 'Questions {{from}} – {{to}}', { from: section.from, to: section.to })}</div>
                                                        <div className="text-xs opacity-90">{t('course_tests.tests.n_answered', '{{answered}} / {{total}} answered', { answered: answeredCount, total: section.questions.length })}</div>
                                                        {liveScore && (
                                                            <div className="text-xs font-bold mt-1">{t('course_tests.tests.part_score', 'Part score: {{score}} / {{total}}', { score: liveScore.score, total: liveScore.total })}</div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className={`${theme.body} p-4 space-y-6`}>
                                                    {section.questions.map(renderQuestion)}
                                                </div>
                                            </section>
                                        </React.Fragment>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {testQuestions.map(renderQuestion)}
                            </div>
                        )}
                    </fieldset>

                    <FormActions className="mt-8 md:border-t md:pt-6">
                        <Button variant="secondary" onClick={() => leaveForm(handleBackToDashboard)} disabled={isSaving}>{t('course_tests.tests.cancel', 'Cancel')}</Button>
                        <Button onClick={handleSubmit} disabled={submitDisabled}>
                            {isSaving ? <Spinner size="sm" /> : (isEditing ? t('course_tests.tests.save_grading', 'Save Grading & Score') : t('course_tests.tests.submit_view_score', 'Submit & View Score'))}
                        </Button>
                    </FormActions>
                </div>
            )}
        </Card>
    );
}
