import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, collection, query, onSnapshot, addDoc, serverTimestamp, getDoc, where, getDocs } from 'firebase/firestore';
import { Dumbbell, Utensils, User, Camera, AlertTriangle, CheckCircle, Save, Scale, Activity, Zap, Search, PlusCircle, CalendarCheck, Clock, RefreshCw, Trash2, Droplet, Bell, Heart, ArrowRight, X } from 'lucide-react';

// --- CONFIGURAÇÕES DE FIREBASE REAIS (SUBSTITUA PELOS SEUS DADOS) ---
// ATENÇÃO: Você DEVE substituir todos os placeholders "SEU_..._AQUI" pelos dados
// do seu projeto no Console do Firebase para que a aplicação funcione.
const FIREBASE_API_KEY = "SEU_API_KEY_AQUI"; 
const FIREBASE_AUTH_DOMAIN = "SEU_AUTH_DOMAIN_AQUI"; 
const FIREBASE_PROJECT_ID = "SEU_PROJECT_ID_AQUI"; 
const FIREBASE_STORAGE_BUCKET = "SEU_STORAGE_BUCKET_AQUI"; 
const FIREBASE_MESSAGING_SENDER_ID = "SEU_MESSAGING_SENDER_ID_AQUI"; 
const FIREBASE_APP_ID = "SEU_APP_ID_AQUI_FIREBASE"; // Não confundir com o appId do Canvas

// ID de aplicação customizado (usado para isolar dados no Firestore - pode ser o Project ID)
const appId = FIREBASE_PROJECT_ID; 

const firebaseConfig = {
    apiKey: FIREBASE_API_KEY,
    authDomain: FIREBASE_AUTH_DOMAIN,
    projectId: FIREBASE_PROJECT_ID,
    storageBucket: FIREBASE_STORAGE_BUCKET, 
    messagingSenderId: FIREBASE_MESSAGING_SENDER_ID,
    appId: FIREBASE_APP_ID
};

// Como não estamos no ambiente Canvas, o token inicial é nulo (força login anônimo ou o usuário autenticado)
const initialAuthToken = null; 


// Mock de dados para simular as funcionalidades da IA e Nutrição
const MOCK_FOOD_DATABASE = [
  { name: 'Peito de Frango Grelhado', category: 'Proteína', kcal: 165, description: 'Excelente fonte de proteína magra.' },
  { name: 'Ovos Cozidos', category: 'Proteína', kcal: 78, description: 'Ricos em nutrientes e saciedade.' },
  { name: 'Brócolis Cozido', category: 'Vegetal', kcal: 55, description: 'Baixo em calorias, alto em fibras.' },
  { name: 'Arroz Integral', category: 'Carboidrato', kcal: 112, description: 'Carboidrato complexo de baixo índice glicêmico.' },
  { name: 'Batata Doce', category: 'Carboidrato', kcal: 86, description: 'Energia de liberação lenta.' },
  { name: 'Salmão Assado', category: 'Proteína/Gordura', kcal: 208, description: 'Rico em Ômega-3.' },
  { name: 'Pão Integral', category: 'Carboidrato', kcal: 250, description: 'Carboidrato simples.' },
  { name: 'Doce', category: 'Carboidrato/Açúcar', kcal: 400, description: 'Alto em açúcares.' },
];

// Mapeamento de Fator de Atividade para BMR (fator de Harris-Benedict)
const ACTIVITY_FACTORS = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  alto: 1.725,
};

// --- Funções de Cálculo (MOCK) ---
const calculateTDEE = (profile) => {
  const { height, weight, activityLevel } = profile;
  if (!height || !weight || !activityLevel) return 0;
  
  // Fórmula simplificada de BMR (Mock - sem considerar idade/gênero)
  const bmr = 10 * weight + 6.25 * height - 5 * 30 + 5; // Usando 30 como idade padrão
  
  const factor = ACTIVITY_FACTORS[activityLevel] || 1.2;
  return Math.round(bmr * factor);
};

// FUNÇÃO ATUALIZADA para calcular calorias a partir da nova estrutura de log
const calculateFoodKcal = (log) => {
    // 1. Achatamento de todos os itens consumidos de todos os logs do dia
    const allConsumedItems = log.flatMap(logEntry => {
        if (logEntry.consumedItems && Array.isArray(logEntry.consumedItems)) {
            return logEntry.consumedItems;
        }
        // Fallback para logs antigos (string simples)
        if (logEntry.food) {
            return [{ item: logEntry.food, quantity: 'N/A' }]; 
        }
        return [];
    });
    
    // 2. Soma das calorias (Mock)
    return allConsumedItems.reduce((sum, item) => {
        const itemName = item.item || '';

        // Mock: procura correspondência no banco de dados mockado
        const foodItem = MOCK_FOOD_DATABASE.find(f => itemName.toLowerCase().includes(f.name.toLowerCase()));
        
        // Se houver correspondência, usa o valor da mock database. Se não, assume um valor padrão (300 kcal).
        if (foodItem) return sum + foodItem.kcal;
        
        return sum + 300; 
    }, 0);
};

// Função atualizada para incluir hidratação
const calculateDailyProgress = (consumedKcal, tdee, waterGoalMet) => {
    const goalKcal = tdee - 500; // Déficit de 500 kcal para perda de peso
    const balance = consumedKcal - goalKcal;
    
    // Mock de progresso: ~7700 kcal = 1kg de gordura
    let kgChange = balance / 7700; 
    
    // Ajuste MOCK: Pequeno bônus de 5% se a meta de água foi atingida (simulando metabolismo otimizado)
    if (waterGoalMet && kgChange < 0) {
        kgChange *= 1.05; // Perde 5% mais
    } else if (!waterGoalMet && kgChange > 0) {
        kgChange *= 1.05; // Ganha 5% mais
    }

    // Mock de composição corporal
    let weightChange = -kgChange; // Negativo se houve déficit (perda)
    let leanMassChange = 0;
    let fatChange = 0;

    if (weightChange > 0) { // Ganho de Peso
        fatChange = weightChange * 0.7; // 70% gordura
        leanMassChange = weightChange * 0.3; // 30% massa magra
    } else { // Perda de Peso (Déficit calórico)
        fatChange = weightChange * 0.8; // 80% perda é gordura
        leanMassChange = weightChange * 0.2; // 20% perda é massa magra (inevitável)
    }

    let messageBase;
    if (weightChange > 0) {
        messageBase = `Você ganhou ${Math.abs(weightChange).toFixed(2)} kg hoje.`;
    } else {
        messageBase = `Você perdeu ${Math.abs(weightChange).toFixed(2)} kg hoje.`;
    }

    let finalMessage = messageBase;
    if (waterGoalMet) {
        finalMessage += " Ótimo! A meta de hidratação foi alcançada, potencializando seus resultados.";
    } else {
        finalMessage += " Atenção: A meta de hidratação não foi atingida, o que pode impactar o metabolismo.";
    }

    return {
        weightChange: weightChange,
        leanMassChange: leanMassChange,
        fatChange: fatChange,
        message: finalMessage
    };
};


const simulateProgressAnalysis = (currentWeight, targetWeight, photoCount, log) => {
  if (!currentWeight || !targetWeight) return 'Preencha seu peso e meta no Perfil para iniciar a análise.';

  const diff = currentWeight - targetWeight;
  const daysLogged = new Set(log.map(item => item.timestamp?.toDate()?.toISOString().split('T')[0])).size;

  if (photoCount === 0) {
    return 'Nenhuma foto registrada neste mês. Registre sua foto para que a IA possa analisar seu progresso visualmente.';
  }

  let progressMessage;
  let weightChange = 0;
  let leanMassChange = 0;
  let fatChange = 0;

  if (daysLogged < 7) {
      progressMessage = "Poucos dias de registro. A IA precisa de mais dados para uma avaliação precisa.";
  } else {
      // Mock de progressão: Assume-se que se a meta não foi atingida, há progresso
      if (diff > 0) {
          weightChange = -(daysLogged * 0.05); // Perda de 50g por dia (mock)
          fatChange = weightChange * 0.8; // 80% da perda é gordura
          leanMassChange = weightChange * 0.2; // 20% é massa magra (inevitável)
          progressMessage = `Você está a ${diff.toFixed(1)}kg de sua meta. A análise de dados sugere uma perda de peso média de 50g/dia.`;
      } else {
          progressMessage = 'Meta de peso atingida ou superada! A análise visual confirma que você está no seu melhor.';
      }
  }


  return {
      message: progressMessage,
      weightChange: weightChange.toFixed(2),
      leanMassChange: leanMassChange.toFixed(2),
      fatChange: fatChange.toFixed(2),
  };
};

const App = () => {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  
  // ESTADO: Controla se a página de introdução já foi vista/aceita
  const [hasSeenLanding, setHasSeenLanding] = useState(false);


  // Estados principais do aplicativo
  const [activeTab, setActiveTab] = useState('profile');
  const [profile, setProfile] = useState({});
  const [foodLog, setFoodLog] = useState([]);
  const [waterLog, setWaterLog] = useState([]); 
  const [progressPhotos, setProgressPhotos] = useState([]);
  const [workoutLog, setWorkoutLog] = useState([]);
  const [dailyProgressLog, setDailyProgressLog] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Estado para Modal/Alert
  const [modal, setModal] = useState({ visible: false, title: '', content: null });

  const showModal = (title, content) => setModal({ visible: true, title, content });
  const hideModal = () => setModal({ visible: false, title: '', content: null });


  // --- 1. FIREBASE INITIALIZATION AND AUTH ---
  useEffect(() => {
    try {
      // Usando a configuração real definida acima
      const app = initializeApp(firebaseConfig); 
      const firestore = getFirestore(app);
      const authInstance = getAuth(app);

      setDb(firestore);
      setAuth(authInstance);

      const authenticate = async () => {
        if (initialAuthToken) {
          // Esta linha será sempre false fora do ambiente Canvas,
          // mas a mantemos para completude se você usar um token customizado.
          await signInWithCustomToken(authInstance, initialAuthToken);
        } else {
          // Loga o usuário anonimamente se não houver token customizado
          await signInAnonymously(authInstance);
        }
      };

      const unsubscribe = onAuthStateChanged(authInstance, (user) => {
        if (user) {
          setUserId(user.uid);
        } else {
          // Se não houver usuário logado (primeira visita), tenta autenticar.
          authenticate().catch(e => {
            console.error("Erro na autenticação:", e);
            setError("Falha na autenticação.");
          });
        }
        setIsAuthReady(true);
        setLoading(false);
      });

      return () => unsubscribe();

    } catch (e) {
      console.error("Erro na inicialização do Firebase:", e);
      setError("Falha na inicialização. Verifique se a configuração do Firebase está correta.");
      setLoading(false);
    }
  }, []);

  // --- 2. FIRESTORE DATA LISTENERS (onSnapshot) ---
  const profileDocPath = (uid) => `artifacts/${appId}/users/${uid}/profile/data`;
  const collectionPath = (uid, collectionName) => `artifacts/${appId}/users/${uid}/${collectionName}`;

  const setupSnapshotListener = useCallback((collectionName, setter) => {
    if (!db || !userId || !isAuthReady) return;

    if (collectionName === 'profile') {
      const docRef = doc(db, profileDocPath(userId));
      const unsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
          setter(docSnap.data());
          // Verifica se o termo de introdução foi aceito e atualiza o estado
          if (docSnap.data().acceptedLanding) {
            setHasSeenLanding(true);
          }
        } else {
          setter({ role: 'student', waterGoal: 2000 }); // Define role e meta de água padrão
        }
      }, (err) => console.error(`Erro ao carregar o perfil:`, err));
      return unsubscribe;
    }

    // Para coleções (foodLog, progressPhotos, workoutLog, dailyProgress, waterLog)
    const q = query(collection(db, collectionPath(userId, collectionName)));
    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      const items = [];
      querySnapshot.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      setter(items.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));
    }, (err) => console.error(`Erro ao carregar ${collectionName}:`, err));
    return unsubscribe;
  }, [db, userId, isAuthReady]);

  // Efeito para configurar todos os listeners
  useEffect(() => {
    if (!isAuthReady || !userId) return;

    const unsubscribers = [
      setupSnapshotListener('profile', setProfile),
      setupSnapshotListener('foodLog', setFoodLog),
      setupSnapshotListener('waterLog', setWaterLog), 
      setupSnapshotListener('progressPhotos', setProgressPhotos),
      setupSnapshotListener('workoutLog', setWorkoutLog),
      setupSnapshotListener('dailyProgress', setDailyProgressLog),
    ];

    return () => unsubscribers.forEach(unsub => unsub && unsub());
  }, [setupSnapshotListener, isAuthReady, userId]);
  
  // --- 3. Página de Introdução ---
  const LandingPage = () => {
      const [isAccepted, setIsAccepted] = useState(false);
      const [isSaving, setIsSaving] = useState(false);

      const handleAccept = async () => {
          if (!db || !userId) return;
          setIsSaving(true);
          try {
              // Salva a aceitação no perfil do usuário
              await setDoc(doc(db, profileDocPath(userId)), { acceptedLanding: true }, { merge: true });
              setHasSeenLanding(true); // Permite o acesso ao app
          } catch (e) {
              console.error("Erro ao aceitar termos:", e);
              showModal('Erro', <p className='text-red-700'>Falha ao salvar a aceitação dos termos. Tente novamente.</p>);
          } finally {
              setIsSaving(false);
          }
      };

      return (
          <div className="min-h-screen bg-indigo-50 flex items-center justify-center p-6">
              <div className="bg-white p-8 rounded-2xl shadow-2xl max-w-lg w-full space-y-6 text-center">
                  <Heart className="w-16 h-16 text-indigo-600 mx-auto animate-pulse" />
                  <h2 className="text-3xl font-extrabold text-gray-900">
                      Bem-vindo ao <span className="text-indigo-600">Saúde para sua Vida</span>
                  </h2>
                  <p className="text-gray-600 leading-relaxed">
                      Este aplicativo foi criado para ser seu **diário digital de bem-estar**. 
                      Ele ajuda você a monitorar sua alimentação, hidratação, treinos e progresso corporal, 
                      fornecendo dados valiosos para que você e seu Personal Trainer (se tiver um) possam 
                      tomar decisões informadas.
                  </p>
                  
                  <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200">
                      <p className="text-lg font-bold text-yellow-800">
                          O resultado que deseja alcançar só virá com o tempo e dedicação.
                      </p>
                      <p className="text-sm text-yellow-700 mt-1">
                          Lembre-se: o aplicativo é uma ferramenta, não uma solução mágica.
                      </p>
                  </div>

                  <Checkbox 
                      label="Eu entendo a proposta do app e confirmo que ele é uma ferramenta de controle para minha saúde e bem-estar."
                      checked={isAccepted}
                      onChange={(e) => setIsAccepted(e.target.checked)}
                      className="mt-4 justify-center"
                  />
                  
                  <button
                      onClick={handleAccept}
                      disabled={!isAccepted || isSaving}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-lg flex items-center justify-center disabled:bg-indigo-400"
                  >
                      {isSaving ? 'Aguarde...' : 'Começar a Cuidar da Saúde'}
                      {!isSaving && <ArrowRight className="ml-2 w-5 h-5" />}
                  </button>
              </div>
          </div>
      );
  };


  // Verifica o estado inicial
  if (loading) return <LoadingScreen message="Inicializando o aplicativo..." />;
  if (error) return <ErrorScreen message={error} />;
  if (!userId) return <LoadingScreen message="Aguardando autenticação..." />;
  
  // Exibe a Landing Page se o usuário ainda não a aceitou
  if (!hasSeenLanding) {
      return <LandingPage />;
  }


  // --- 4. Aba de Perfil (Cadastro) ---
  const ProfileTab = () => {
    const [formData, setFormData] = useState({
      role: profile.role || 'student',
      name: profile.name || '',
      height: profile.height || '',
      weight: profile.weight || '',
      targetWeight: profile.targetWeight || '',
      activityLevel: profile.activityLevel || 'moderado',
      trains: profile.trains || 'no',
      can_be_managed: profile.can_be_managed || false, // Permissão do aluno
      waterGoal: profile.waterGoal || 2000, // NOVO: Meta de água em ml
      // Campos Personal Trainer
      cpf: profile.cpf || '',
      card_number: profile.card_number || '',
      is_autonomo: profile.is_autonomo || false,
      data_agreement: profile.data_agreement || false,
    });
    const [isSaving, setIsSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);

    const handleChange = (e) => {
      const { name, value, type, checked } = e.target;
      setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const handleSaveProfile = async () => {
      if (!db || !userId) return;
      setIsSaving(true);
      setSaveMessage(null);
      
      const parsedData = {
        ...formData,
        height: parseFloat(formData.height) || 0,
        weight: parseFloat(formData.weight) || 0,
        targetWeight: parseFloat(formData.targetWeight) || 0,
        waterGoal: parseFloat(formData.waterGoal) || 2000, // Salvar meta de água
        acceptedLanding: true, // Garante que a flag de introdução está salva
      };

      try {
        await setDoc(doc(db, profileDocPath(userId)), parsedData, { merge: true });
        setSaveMessage({ type: 'success', text: 'Perfil salvo com sucesso!' });
      } catch (e) {
        console.error("Erro ao salvar perfil:", e);
        setSaveMessage({ type: 'error', text: 'Erro ao salvar o perfil.' });
      } finally {
        setIsSaving(false);
        setTimeout(() => setSaveMessage(null), 3000);
      }
    };

    const isPersonalAndInvalid = formData.role === 'personal' && !formData.data_agreement;

    return (
      <div className="space-y-6 p-4">
        <h2 className="text-2xl font-bold text-gray-800">Meu Perfil e Função</h2>
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
            <Select 
                label="Eu sou um(a):" 
                name="role" 
                value={formData.role} 
                onChange={handleChange}
                className="font-bold border-indigo-500"
            >
                <option value="student">Aluno(a)</option>
                <option value="personal">Personal Trainer</option>
            </Select>

          <Input label="Nome Completo" type="text" name="name" value={formData.name} onChange={handleChange} />
          
          {formData.role === 'personal' ? (
              <div className="space-y-4 pt-2 border-t border-gray-100">
                  <h3 className="text-lg font-semibold text-gray-700">Dados Profissionais (Personal Trainer)</h3>
                  
                  <Input 
                    label="CPF" 
                    type="text" 
                    name="cpf" 
                    value={formData.cpf} 
                    onChange={handleChange} 
                    placeholder="Apenas números" 
                  />
                  
                  <Input 
                    label="Número da Carteirinha Profissional" 
                    type="text" 
                    name="card_number" 
                    value={formData.card_number} 
                    onChange={handleChange} 
                    placeholder="CREF/Registro (Opcional se for autônomo)" 
                  />
                  
                  <Checkbox 
                      label="Sou um(a) Profissional Autônomo(a)" 
                      name="is_autonomo" 
                      checked={formData.is_autonomo} 
                      onChange={handleChange} 
                  />
                  
                  <div className={`p-3 rounded-xl border ${formData.data_agreement ? 'border-green-400 bg-green-50' : 'border-red-400 bg-red-50'}`}>
                    <p className="text-sm font-bold mb-2">Acordo de Segurança de Dados</p>
                    <Checkbox 
                        label="Li e concordo com a política de segurança e privacidade dos dados dos alunos (necessário para compartilhar logs de treino e dieta e atender alunos)."
                        name="data_agreement" 
                        checked={formData.data_agreement} 
                        onChange={handleChange} 
                    />
                    {!formData.data_agreement && (
                        <p className="text-xs text-red-700 mt-2">Você deve concordar para salvar seu perfil como Personal Trainer.</p>
                    )}
                  </div>
              </div>
          ) : (
              // Campos Padrão para Aluno
              <>
                  <Input label="Altura (cm)" type="number" name="height" value={formData.height} onChange={handleChange} />
                  <Input label="Peso Atual (kg)" type="number" name="weight" value={formData.weight} onChange={handleChange} />
                  <Input label="Meta de Peso (kg)" type="number" name="targetWeight" value={formData.targetWeight} onChange={handleChange} />

                  <Input 
                    label="Meta Diária de Água (ml)" 
                    type="number" 
                    name="waterGoal" 
                    value={formData.waterGoal} 
                    onChange={handleChange} 
                    min="500"
                  />

                  <Select label="Nível de Atividade" name="activityLevel" value={formData.activityLevel} onChange={handleChange}>
                      <option value="sedentario">Sedentário (Pouco ou nenhum exercício)</option>
                      <option value="leve">Leve (Exercício 1-3 vezes/semana)</option>
                      <option value="moderado">Moderado (Exercício 3-5 vezes/semana)</option>
                      <option value="alto">Alto (Exercício 6-7 vezes/semana)</option>
                  </Select>

                  <Select label="Treina em Academia?" name="trains" value={formData.trains} onChange={handleChange}>
                      <option value="no">Não</option>
                      <option value="yes">Sim</option>
                  </Select>
                  
                  <Checkbox 
                      label="Autorizo meu Personal Trainer (se eu tiver um) a visualizar meus logs de treino e alimentação." 
                      name="can_be_managed" 
                      checked={formData.can_be_managed} 
                      onChange={handleChange} 
                  />
              </>
          )}

          <button
            onClick={handleSaveProfile}
            disabled={isSaving || isPersonalAndInvalid}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-indigo-400"
          >
            {isSaving ? 'Salvando...' : 'Salvar Perfil'}
            {!isSaving && <Save className="ml-2 w-5 h-5" />}
          </button>
          {saveMessage && (
            <Message type={saveMessage.type} text={saveMessage.text} />
          )}
        </div>
        <p className="text-xs text-gray-500 mt-4 break-words">ID do Usuário (Seu Código de Aluno/Personal): <span className="font-mono font-bold text-gray-700">{userId}</span></p>
      </div>
    );
  };

  // --- RASTREADOR DE ÁGUA ---
  const WaterTracker = () => {
    const today = new Date().toISOString().split('T')[0];
    const waterGoal = profile.waterGoal || 2000;
    
    const todaysWaterLog = waterLog.filter(item => {
        const itemDate = item.timestamp && item.timestamp.toDate ? item.timestamp.toDate().toISOString().split('T')[0] : '';
        return itemDate === today;
    });
    
    const consumedWater = todaysWaterLog.reduce((sum, item) => sum + (item.volumeMl || 0), 0);
    const remainingWater = Math.max(0, waterGoal - consumedWater);
    const percentage = Math.min(100, (consumedWater / waterGoal) * 100);

    const handleLogWater = async (volumeMl) => {
        if (!db || !userId) return;
        try {
            await addDoc(collection(db, collectionPath(userId, 'waterLog')), {
                volumeMl,
                timestamp: serverTimestamp(),
            });
        } catch (e) {
            console.error("Erro ao registrar água:", e);
        }
    };
    
    // Simulação de Lembrete de Água
    const handleSetReminder = () => {
        showModal('Lembrete de Água', 
            <div className="p-4 text-center">
                <p className='text-gray-700'>Lembrete de água ativado!</p>
                <p className='text-sm text-gray-500'>A cada hora, um lembrete seria enviado para beber água.</p>
            </div>
        );
    };

    return (
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
            <h3 className="text-xl font-semibold text-blue-700 flex items-center justify-between">
                Rastreador de Água <Droplet className='w-6 h-6'/>
            </h3>
            
            <div className="flex justify-between text-sm font-semibold text-gray-700">
                <span>Consumido: {(consumedWater / 1000).toFixed(2)} L</span>
                <span>Meta: {(waterGoal / 1000).toFixed(2)} L</span>
            </div>
            
            <div className="w-full bg-blue-100 rounded-full h-6 overflow-hidden shadow-inner">
                <div 
                    className={`h-6 rounded-full transition-all duration-500 bg-blue-500`} 
                    style={{ width: `${percentage}%` }}
                    title={`${percentage.toFixed(1)}% da meta alcançada`}
                ></div>
            </div>
            
            <p className='text-center text-sm font-medium text-gray-600'>
                Faltam {remainingWater} ml
            </p>
            
            <div className='flex justify-around space-x-2'>
                <button onClick={() => handleLogWater(250)} className='flex-1 bg-blue-200 hover:bg-blue-300 text-blue-800 font-bold py-2 rounded-lg text-sm'>+ 250ml</button>
                <button onClick={() => handleLogWater(500)} className='flex-1 bg-blue-300 hover:bg-blue-400 text-blue-800 font-bold py-2 rounded-lg text-sm'>+ 500ml</button>
                <button onClick={() => handleLogWater(1000)} className='flex-1 bg-blue-400 hover:bg-blue-500 text-blue-800 font-bold py-2 rounded-lg text-sm'>+ 1L</button>
            </div>
            
            <button
                onClick={handleSetReminder}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 rounded-xl transition duration-200 shadow-md flex items-center justify-center"
            >
                <Bell className="w-5 h-5 mr-2" />
                Definir Lembrete de Água
            </button>
        </div>
    );
  };


  // --- 4. Aba de Alimentação (Food Log) com Termômetro e Conclusão Diária ---
  const FoodTab = () => {
    const [currentItem, setCurrentItem] = useState('');
    const [currentQuantity, setCurrentQuantity] = useState('');
    const [currentItemsToLog, setCurrentItemsToLog] = useState([]);
    
    const [isLogging, setIsLogging] = useState(false);
    
    // Filtra o registro do dia atual
    const today = new Date().toISOString().split('T')[0];
    const todaysFoodLog = foodLog.filter(item => {
        const itemDate = item.timestamp instanceof Date 
            ? item.timestamp.toISOString().split('T')[0] 
            : item.timestamp && item.timestamp.toDate ? item.timestamp.toDate().toISOString().split('T')[0] : '';
        return itemDate === today;
    });
    
    const isTodayLogged = todaysFoodLog.length > 0;
    
    const isDayCompleted = dailyProgressLog.some(item => {
        const itemDate = item.timestamp && item.timestamp.toDate ? item.timestamp.toDate().toISOString().split('T')[0] : '';
        return itemDate === today;
    });

    // Cálculos de Calorias
    const tdee = calculateTDEE(profile);
    const consumedKcal = calculateFoodKcal(todaysFoodLog);
    
    // Cálculos de Água
    const waterGoal = profile.waterGoal || 2000;
    const todaysWaterLog = waterLog.filter(item => {
        const itemDate = item.timestamp && item.timestamp.toDate ? item.timestamp.toDate().toISOString().split('T')[0] : '';
        return itemDate === today;
    });
    const consumedWater = todaysWaterLog.reduce((sum, item) => sum + (item.volumeMl || 0), 0);
    const waterGoalMet = consumedWater >= waterGoal;

    
    // Definição de metas: 500kcal de déficit para emagrecimento (mock)
    const goalKcal = tdee > 0 ? tdee - 500 : 0;
    const balance = consumedKcal - goalKcal;

    // NOVO: Adiciona um item à lista temporária
    const handleAddItemToList = () => {
        if (!currentItem.trim()) {
            showModal('Atenção', <p className='text-yellow-700'>O nome do alimento é obrigatório.</p>);
            return;
        }
        
        setCurrentItemsToLog(prev => [
            ...prev, 
            { 
                item: currentItem.trim(), 
                quantity: currentQuantity.trim() || 'Quantidade não especificada' 
            }
        ]);
        setCurrentItem('');
        setCurrentQuantity('');
    };
    
    // NOVO: Remove um item da lista temporária
    const handleRemoveItem = (index) => {
        setCurrentItemsToLog(prev => prev.filter((_, i) => i !== index));
    };

    // NOVO: Registra o log completo com a lista de itens
    const handleLogFood = async () => {
      if (!db || !userId || currentItemsToLog.length === 0) {
        showModal('Atenção', <p className='text-yellow-700'>Adicione pelo menos um item de alimentação à lista antes de salvar.</p>);
        return;
      }
      setIsLogging(true);
      try {
        await addDoc(collection(db, collectionPath(userId, 'foodLog')), {
          consumedItems: currentItemsToLog, // Salva a lista estruturada
          timestamp: serverTimestamp(),
          date: today,
        });
        setCurrentItemsToLog([]);
        showModal('Sucesso', <p className='text-green-700'>Refeição registrada com sucesso!</p>);
      } catch (e) {
        console.error("Erro ao registrar alimento:", e);
      } finally {
        setIsLogging(false);
      }
    };
    
    const handleCompleteDay = async () => {
        if (isDayCompleted) return;
        if (!isTodayLogged) {
            showModal('Dia Incompleto', <p className='text-red-700'>Você deve registrar pelo menos um alimento antes de concluir o dia.</p>);
            return;
        }

        const progress = calculateDailyProgress(consumedKcal, tdee, waterGoalMet);

        try {
            await addDoc(collection(db, collectionPath(userId, 'dailyProgress')), {
                date: today,
                consumedKcal,
                goalKcal,
                balance,
                waterGoalMet, // Salvar se a meta de água foi atingida
                ...progress,
                timestamp: serverTimestamp(),
            });
            showModal('Dia Concluído!', (
                <div className='p-4 text-center'>
                    <CalendarCheck className='w-12 h-12 text-green-500 mx-auto mb-3'/>
                    <h4 className='font-bold text-lg text-green-700'>Registro Diário Salvo!</h4>
                    <p className='text-gray-700 mt-2'>Seu dia foi concluído com sucesso.</p>
                    <p className='mt-3 font-semibold'>Progresso Calculado:</p>
                    <p className='text-blue-600'>{progress.message}</p>
                    <p className='text-xs text-gray-500 mt-1'>Detalhes no Log de Progresso.</p>
                </div>
            ));
        } catch (e) {
            console.error("Erro ao concluir o dia:", e);
            showModal('Erro', <p className='text-red-700'>Falha ao concluir o dia.</p>);
        }
    };

    // Componente Termômetro de Calorias
    const CalorieThermometer = () => {
        if (!profile.weight || !profile.height) {
            return <div className="p-3 bg-yellow-100 rounded-xl text-yellow-700">Preencha Peso e Altura no Perfil para calcular as calorias.</div>;
        }

        const percentage = goalKcal > 0 ? Math.min(150, (consumedKcal / goalKcal) * 100) : 0;
        const barColor = percentage <= 100 ? 'bg-green-500' : 'bg-red-500';
        const status = percentage <= 100 ? 'Dentro da Meta' : 'Acima da Meta';

        return (
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                <h3 className="font-bold text-gray-700 mb-3 flex items-center">
                    <Zap className="w-5 h-5 mr-2 text-indigo-500"/> Termômetro de Calorias
                </h3>
                <div className="flex justify-between text-sm font-semibold mb-1">
                    <span>Consumido: {consumedKcal} kcal</span>
                    <span>Meta Diária: {goalKcal} kcal</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-4 overflow-hidden shadow-inner">
                    <div 
                        className={`h-4 rounded-full transition-all duration-500 ${barColor}`} 
                        style={{ width: `${percentage}%` }}
                        title={`${percentage.toFixed(1)}% da meta alcançada`}
                    ></div>
                </div>
                
                <div className={`mt-2 p-2 rounded-lg text-sm font-bold ${percentage <= 100 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    <p>Status: {status}</p>
                    <p>Balanço: {balance > 0 ? `+${balance} kcal` : `${balance} kcal`}</p>
                </div>
                <p className='text-xs text-gray-500 mt-2'>Seu Gasto Energético Total (TDEE) simulado é de {tdee} kcal.</p>
            </div>
        );
    };

    return (
      <div className="space-y-6 p-4">
        <h2 className="text-2xl font-bold text-gray-800">Alimentação e Hidratação</h2>

        {/* Rastreador de Água */}
        <WaterTracker />

        {/* Termômetro de Calorias */}
        <CalorieThermometer />

        {/* Módulo de Log Diário de Comida */}
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
          <h3 className="text-xl font-semibold text-gray-700">Registrar Refeição do Dia</h3>
          
          <div className='flex space-x-2'>
            <div className='flex-grow'>
                <Input 
                    label="Alimento (Ex: Peito de frango)" 
                    type="text" 
                    value={currentItem} 
                    onChange={(e) => setCurrentItem(e.target.value)} 
                    placeholder="Nome do Alimento (Obrigatório)"
                />
            </div>
            <div className='w-1/3'>
                <Input 
                    label="Quantidade" 
                    type="text" 
                    value={currentQuantity} 
                    onChange={(e) => setCurrentQuantity(e.target.value)} 
                    placeholder="Ex: 100g, 2 folhas, 1"
                />
            </div>
          </div>
          
          <button
            onClick={handleAddItemToList}
            disabled={!currentItem.trim()}
            className="w-full bg-yellow-500 hover:bg-yellow-600 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-yellow-400"
          >
            <PlusCircle className="w-5 h-5 mr-2" />
            Adicionar Item à Refeição
          </button>
          
          {/* Lista de Itens a Serem Logados */}
          {currentItemsToLog.length > 0 && (
              <div className='border-t pt-4 space-y-2'>
                  <p className='font-semibold text-gray-700'>Itens na Refeição ({currentItemsToLog.length}):</p>
                  <ul className='space-y-1 p-2 border rounded-lg bg-gray-50'>
                      {currentItemsToLog.map((item, index) => (
                          <li key={index} className='flex justify-between items-center text-sm p-2 bg-white rounded-lg shadow-sm'>
                              <span className='font-medium text-gray-800'>{item.item}</span>
                              <div className='flex items-center space-x-2'>
                                  <span className='text-gray-600 text-xs italic'>({item.quantity})</span>
                                  <button onClick={() => handleRemoveItem(index)} className='text-red-500 hover:text-red-700 p-1'>
                                      <X className='w-4 h-4'/>
                                  </button>
                              </div>
                          </li>
                      ))}
                  </ul>
                  
                  <button
                    onClick={handleLogFood}
                    disabled={isLogging}
                    className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-green-400 mt-3"
                  >
                    {isLogging ? 'Registrando...' : 'Salvar Refeição Completa'}
                  </button>
              </div>
          )}
          
        </div>
        
        {/* Aviso Incompleto */}
        {!isTodayLogged && (
            <div className="flex items-center p-3 bg-red-100 border border-red-400 rounded-xl text-red-700 shadow-md">
                <AlertTriangle className="w-5 h-5 mr-3 flex-shrink-0" />
                <span className="font-semibold text-sm">Registro Incompleto:</span>
                <span className="ml-2 text-sm">Você ainda não registrou o que comeu hoje.</span>
            </div>
        )}

        
        {/* Botão Concluir Dia */}
        <button
            onClick={handleCompleteDay}
            disabled={isDayCompleted}
            className={`w-full font-semibold py-4 rounded-xl transition duration-200 shadow-md flex items-center justify-center ${
                isDayCompleted ? 'bg-gray-400 text-white' : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
        >
            <CalendarCheck className="w-5 h-5 mr-2" />
            {isDayCompleted ? 'Dia Concluído' : 'Concluir Dia e Ver Progresso Diário'}
        </button>
      </div>
    );
  };

  // --- 5. Aba de Treino (Geração e Log) ---
  
  // Novo Modal para Registro Detalhado de Atividade (Força ou Cardio)
  const ActivityEntryModal = ({ onSave, isPersonal }) => {
    const [activityType, setActivityType] = useState('strength'); // 'strength' or 'cardio'
    const [name, setName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    
    // State for Strength
    const [sets, setSets] = useState([{ reps: '', weight: '', rest: 60 }]);

    // State for Cardio
    const [duration, setDuration] = useState(''); // minutes
    const [speed, setSpeed] = useState(''); // km/h (mock)
    const [intensity, setIntensity] = useState('running'); // 'running' or 'walking'

    const updateSet = (index, field, value) => {
        const newSets = [...sets];
        newSets[index][field] = value;
        setSets(newSets);
    };

    const addSet = () => {
        setSets([...sets, { reps: '', weight: '', rest: 60 }]);
    };

    const removeSet = (index) => {
        setSets(sets.filter((_, i) => i !== index));
    };

    const handleSave = async () => {
        if (!name.trim()) {
            showModal('Erro', <p className='text-red-700'>O nome da atividade é obrigatório.</p>);
            return;
        }

        let activityData = { name: name.trim(), type: activityType, logDate: new Date().toISOString().split('T')[0] };

        if (activityType === 'strength') {
            const validSets = sets.filter(s => s.reps > 0 && s.weight > 0);
            if (validSets.length === 0) {
                 showModal('Erro', <p className='text-red-700'>Adicione pelo menos uma série válida (Repetições e Carga).</p>);
                 return;
            }
            activityData = {
                ...activityData,
                sets: validSets.map(s => ({
                    reps: parseInt(s.reps),
                    weight: parseFloat(s.weight),
                    rest: parseInt(s.rest)
                }))
            };
        } else { // cardio
            if (!duration || !speed) {
                showModal('Erro', <p className='text-red-700'>Duração e Velocidade são obrigatórios para cardio.</p>);
                return;
            }
            activityData = {
                ...activityData,
                durationMinutes: parseFloat(duration),
                speed: parseFloat(speed),
                intensity: intensity
            };
        }
        
        setIsSaving(true);
        await onSave(activityData);
        setIsSaving(false);
        hideModal();
    };

    return (
        <div className="p-4 space-y-4">
            <h3 className="text-xl font-bold text-pink-700">{isPersonal ? 'Registrar para Aluno' : 'Logar Minha Atividade'}</h3>
            
            <Select label="Tipo de Atividade" value={activityType} onChange={(e) => setActivityType(e.target.value)}>
                <option value="strength">Treino de Força (Musculação)</option>
                <option value="cardio">Cardio (Corrida, Caminhada, Bike)</option>
            </Select>
            
            <Input 
                label={`Nome da Atividade (${activityType === 'strength' ? 'Ex: Supino Reto' : 'Ex: Corrida na Esteira'})`}
                type="text" 
                value={name} 
                onChange={(e) => setName(e.target.value)}
            />

            {activityType === 'strength' ? (
                // --- STRENGTH FORM ---
                <div className="space-y-3 p-3 bg-pink-50 rounded-lg">
                    <h4 className='font-semibold text-gray-700 flex justify-between items-center'>
                        Séries (Sets)
                        <button onClick={addSet} className="text-sm text-indigo-600 hover:text-indigo-800 flex items-center">
                            <PlusCircle className='w-4 h-4 mr-1'/> Nova Série
                        </button>
                    </h4>
                    
                    {sets.map((set, index) => (
                        <div key={index} className="flex space-x-2 items-end bg-white p-3 rounded-lg border border-pink-200">
                            <span className="font-bold text-gray-700 w-8 flex-shrink-0">S{index + 1}</span>
                            
                            <Input 
                                label="Repetições" 
                                type="number" 
                                value={set.reps} 
                                onChange={(e) => updateSet(index, 'reps', e.target.value)} 
                                placeholder="Reps"
                            />
                            <Input 
                                label="Carga (kg)" 
                                type="number" 
                                value={set.weight} 
                                onChange={(e) => updateSet(index, 'weight', e.target.value)} 
                                placeholder="Carga"
                            />
                            <Input 
                                label="Intervalo (s)" 
                                type="number" 
                                value={set.rest} 
                                onChange={(e) => updateSet(index, 'rest', e.target.value)} 
                                placeholder="Rest"
                            />
                            
                            <button onClick={() => removeSet(index)} className="p-2 text-red-500 hover:text-red-700">
                                <Trash2 className='w-5 h-5'/>
                            </button>
                        </div>
                    ))}
                </div>
            ) : (
                // --- CARDIO FORM ---
                <div className="space-y-3 p-3 bg-pink-50 rounded-lg">
                    <Input 
                        label="Duração (Minutos)" 
                        type="number" 
                        value={duration} 
                        onChange={(e) => setDuration(e.target.value)} 
                        min="1"
                    />
                    <Input 
                        label="Velocidade (km/h ou similar)" 
                        type="number" 
                        value={speed} 
                        onChange={(e) => setSpeed(e.target.value)} 
                        min="1"
                    />
                    <Select label="Intensidade" value={intensity} onChange={(e) => setIntensity(e.target.value)}>
                        <option value="running">Correndo (Corrida)</option>
                        <option value="walking">Andando (Caminhada)</option>
                        <option value="other">Outro (Ex: Bicicleta, Elíptico)</option>
                    </Select>
                </div>
            )}

            <button
                onClick={handleSave}
                disabled={isSaving || !name.trim()}
                className="w-full bg-pink-600 hover:bg-pink-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-pink-400"
            >
                {isSaving ? 'Salvando...' : 'Salvar Atividade'}
                {!isSaving && <Dumbbell className="ml-2 w-5 h-5" />}
            </button>
        </div>
    );
  };
  
  const simulateWorkoutGeneration = (goal, years, time) => {
    const experienceText = years < 1 ? 'Iniciante' : years < 3 ? 'Intermediário' : 'Avançado';
    const focus = goal === 'hypertrophy' ? 'Ganho de Massa Muscular (Hipertrofia)' : 'Aumento de Força Máxima';
    return {
      title: `Plano de Treino de ${focus} (${experienceText})`,
      duration: `${time} minutos por dia`,
      details: [
        { day: 'Dia 1', focus: 'Peito e Tríceps', exercises: ['Supino Reto (4x8)', 'Tríceps Corda (3x12)'] },
        { day: 'Dia 2', focus: 'Costas e Bíceps', exercises: ['Remada Curvada (4x8)', 'Rosca Direta (3x12)'] },
        { day: 'Dia 3', focus: 'Pernas e Ombros', exercises: ['Agachamento Livre (4x6)', 'Desenvolvimento Militar (3x10)'] },
        { day: 'Dia 4', focus: 'Descanso Ativo', exercises: ['30 min de cardio leve'] },
      ],
      disclaimer: 'Este plano é simulado. A IA usa seu peso e altura para estimar cargas.',
    };
  };

  const WorkoutTab = () => {
    const [goal, setGoal] = useState('hypertrophy');
    const [yearsExperience, setYearsExperience] = useState('');
    const [timePerDay, setTimePerDay] = useState('');
    const [generatedPlan, setGeneratedPlan] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);

    const handleLogWorkout = async (data) => {
        if (!db || !userId) return;
        try {
            await addDoc(collection(db, collectionPath(userId, 'workoutLog')), {
                ...data,
                timestamp: serverTimestamp(),
            });
            showModal('Sucesso!', <p className='text-green-700'>Treino registrado com sucesso!</p>);
        } catch (e) {
            console.error("Erro ao registrar treino:", e);
            showModal('Erro', <p className='text-red-700'>Falha ao registrar treino.</p>);
        }
    };

    const handleGeneratePlan = () => {
      if (!profile.weight || !profile.height) {
        setGeneratedPlan(null);
        showModal('Atenção', <p className='text-yellow-700'>Preencha sua altura e peso no Perfil antes de gerar um treino.</p>);
        return;
      }
      if (!yearsExperience || !timePerDay) {
        setGeneratedPlan(null);
        showModal('Atenção', <p className='text-yellow-700'>Preencha anos de experiência e tempo de treino.</p>);
        return;
      }

      setIsGenerating(true);
      setTimeout(() => {
        const plan = simulateWorkoutGeneration(goal, parseFloat(yearsExperience), timePerDay);
        setGeneratedPlan(plan);
        setIsGenerating(false);
      }, 1500); // Simula o tempo de resposta da IA
    };

    return (
      <div className="space-y-6 p-4">
        <h2 className="text-2xl font-bold text-gray-800">Meus Treinos</h2>

        {/* Log Manual de Treino */}
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
          <h3 className="text-xl font-semibold text-gray-700">Registro Detalhado de Atividade</h3>
          <p className="text-sm text-gray-600">Registre cada exercício ou sessão de cardio com detalhes de repetições, carga e tempo.</p>
          <button
            onClick={() => showModal('Registrar Nova Atividade', <ActivityEntryModal onSave={handleLogWorkout} isPersonal={false} />)}
            className="w-full bg-gray-500 hover:bg-gray-600 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center"
          >
            <PlusCircle className="w-5 h-5 mr-2" />
            Adicionar Exercício / Cardio
          </button>
        </div>
        
        {/* Visualização dos Logs (Simples) */}
         <div className="bg-white p-4 rounded-xl shadow-lg">
            <h3 className="text-xl font-semibold text-gray-700 mb-3">Histórico Recente ({workoutLog.length})</h3>
            <ul className='space-y-2 max-h-60 overflow-y-auto'>
                {workoutLog.slice(0, 5).map(log => (
                    <li key={log.id} className='p-3 bg-gray-50 rounded-lg border border-gray-200 text-sm'>
                        <div className='font-bold text-gray-800 flex justify-between items-center'>
                             {log.name || (log.type === 'strength' ? 'Treino de Força' : 'Sessão de Cardio')}
                             {log.type === 'strength' ? <Dumbbell className='w-4 h-4 text-pink-500'/> : <Clock className='w-4 h-4 text-gray-500'/>}
                        </div>
                        <p className='text-xs text-gray-600'>
                            {log.type === 'strength' 
                                ? `${log.sets.length} séries registradas (Ex: ${log.sets[0].weight}kg x ${log.sets[0].reps} reps)`
                                : `${log.durationMinutes} minutos a ${log.speed} km/h (${log.intensity})`
                            }
                        </p>
                    </li>
                ))}
            </ul>
        </div>


        {/* Gerador de Treino IA */}
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
          <h3 className="text-xl font-semibold text-gray-700">Gerador de Treino (IA Personalizada)</h3>
          <Select label="Objetivo" value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="hypertrophy">Hipertrofia (Ganho de Massa)</option>
            <option value="strength">Força</option>
          </Select>
          <Input 
            label="Anos de Experiência (Ex: 0.5, 2)" 
            type="number" 
            value={yearsExperience} 
            onChange={(e) => setYearsExperience(e.target.value)} 
            min="0"
          />
          <Input 
            label="Tempo por Dia (minutos)" 
            type="number" 
            value={timePerDay} 
            onChange={(e) => setTimePerDay(e.target.value)} 
            min="10"
          />

          <button
            onClick={handleGeneratePlan}
            disabled={isGenerating || !yearsExperience || !timePerDay}
            className="w-full bg-pink-600 hover:bg-pink-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-pink-400"
          >
            {isGenerating ? 'Gerando Plano...' : 'Gerar Plano de Treino'}
            {!isGenerating && <Dumbbell className="ml-2 w-5 h-5" />}
          </button>

          {generatedPlan && (
            <div className="bg-pink-50 p-3 rounded-xl border border-pink-200 mt-4 space-y-2">
              <p className="font-bold text-lg text-pink-700">{generatedPlan.title}</p>
              <p className="text-sm">Duração Média: {generatedPlan.duration}</p>
              <ul className="list-disc list-inside text-sm space-y-1">
                {generatedPlan.details.map((item, index) => (
                  <li key={index} className="text-gray-700">
                    <span className="font-semibold">{item.day}:</span> {item.focus}
                    <ul className="list-none pl-4 text-gray-600">
                      {item.exercises.map((ex, i) => <li key={i}>- {ex}</li>)}
                    </ul>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-500 italic mt-3">{generatedPlan.disclaimer}</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  // --- 6. Aba de Progresso (Fotos e Avaliação) ---
  const ProgressTab = () => {
    const [isUploading, setIsUploading] = useState(false);
    const [analysisResult, setAnalysisResult] = useState(null);

    // Busca a última foto registrada
    const lastPhoto = progressPhotos[0];
    
    // Análise de Progresso Mock
    const progressAnalysis = simulateProgressAnalysis(profile.weight, profile.targetWeight, progressPhotos.length, foodLog);


    const handleUploadPhoto = async () => {
      if (!db || !userId) return;
      setIsUploading(true);
      // Simulação de URL de foto.
      // NOTE: Em uma aplicação real, você faria upload para o Firebase Storage e salvaria o URL real aqui.
      const mockPhotoUrl = `https://placehold.co/400x600/6B46C1/ffffff?text=Foto+Mês+${new Date().getMonth() + 1}`;
      
      try {
        await addDoc(collection(db, collectionPath(userId, 'progressPhotos')), {
          url: mockPhotoUrl,
          month: new Date().getMonth() + 1,
          year: new Date().getFullYear(),
          timestamp: serverTimestamp(),
        });
        showModal('Sucesso', <p className='text-green-700'>Foto de progresso registrada com sucesso!</p>);
      } catch (e) {
        console.error("Erro ao registrar foto:", e);
        showModal('Erro', <p className='text-red-700'>Falha ao registrar foto.</p>);
      } finally {
        setIsUploading(false);
      }
    };

    const handleAnalyzeProgress = () => {
      setAnalysisResult(progressAnalysis);
    };
    
    // Novo Componente para o Dashboard do Personal Trainer
    const RenderPersonalDashboard = () => {
        const [studentId, setStudentId] = useState('');
        const [selectedStudent, setSelectedStudent] = useState(null);
        const [studentLogs, setStudentLogs] = useState([]);
        const [isFetching, setIsFetching] = useState(false);
        
        // Função Mock para buscar um perfil de aluno por ID
        const fetchStudentProfileAndLogs = async (sId) => {
            if (!db || !sId) return;
            setIsFetching(true);
            try {
                // 1. Busca o perfil do aluno
                const profileRef = doc(db, profileDocPath(sId));
                const profileSnap = await getDoc(profileRef);

                if (!profileSnap.exists()) {
                    showModal('Erro', <p className='text-red-700'>Aluno não encontrado.</p>);
                    setSelectedStudent(null);
                    setStudentLogs([]);
                    return;
                }
                
                const studentProfile = profileSnap.data();

                if (studentProfile.role !== 'student' || !studentProfile.can_be_managed) {
                    showModal('Acesso Negado', <p className='text-yellow-700'>O perfil não é de aluno ou ele não autorizou o gerenciamento de dados.</p>);
                    setSelectedStudent(null);
                    setStudentLogs([]);
                    return;
                }

                // 2. Busca o log de progresso diário (simulando logs de dieta e treino)
                const logQuery = query(collection(db, collectionPath(sId, 'dailyProgress')));
                const logSnap = await getDocs(logQuery);
                const logs = logSnap.docs.map(d => ({ id: d.id, ...d.data() }));

                setSelectedStudent(studentProfile);
                setStudentLogs(logs.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));
                showModal('Sucesso', <p className='text-green-700'>Logs do aluno {studentProfile.name || 'sem nome'} carregados.</p>);

            } catch (e) {
                console.error("Erro ao buscar aluno:", e);
                showModal('Erro', <p className='text-red-700'>Falha ao buscar dados do aluno.</p>);
                setSelectedStudent(null);
                setStudentLogs([]);
            } finally {
                setIsFetching(false);
            }
        };

        const handleMockStudentRegistration = async () => {
             showModal('Cadastro de Aluno (Mock)', (
                 <div className="p-4 space-y-3">
                    <p className='text-sm text-gray-700'>Esta função criaria um perfil de aluno e o vincularia a você. Para o teste, use o ID do seu próprio usuário e mude o campo "Eu sou um(a)" para "Aluno(a)" e habilite o gerenciamento na aba Perfil para simular.</p>
                    <button 
                        onClick={hideModal}
                        className="w-full bg-blue-500 text-white py-2 rounded-lg mt-2"
                    >
                        Entendi
                    </button>
                 </div>
             ));
        };
        
        // O Personal Trainer agora registra um treino estruturado para o aluno
        const handleLogForStudent = async (data) => {
            if (!db || !selectedStudent) return;
            
             try {
                await addDoc(collection(db, collectionPath(selectedStudent.id, 'workoutLog')), {
                    ...data,
                    personalId: userId, // Identifica quem registrou
                    timestamp: serverTimestamp(),
                });
                showModal('Sucesso!', <p className='text-green-700'>Treino registrado para {selectedStudent.name || 'o aluno'} com sucesso!</p>);
            } catch (e) {
                console.error("Erro ao registrar treino para aluno:", e);
                showModal('Erro', <p className='text-red-700'>Falha ao registrar treino.</p>);
            }
        };

        return (
            <div className="space-y-6 p-4">
                <h2 className="text-2xl font-bold text-gray-800">Dashboard Personal Trainer</h2>
                
                {/* 1. Busca/Cadastro de Alunos */}
                <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
                    <h3 className="text-xl font-semibold text-gray-700">Gerenciamento de Alunos</h3>
                    <div className="flex space-x-2">
                        <Input 
                            type="text" 
                            value={studentId} 
                            onChange={(e) => setStudentId(e.target.value)} 
                            placeholder="Buscar Aluno pelo ID"
                            className="flex-grow"
                        />
                        <button
                            onClick={() => fetchStudentProfileAndLogs(studentId)}
                            disabled={isFetching || !studentId.trim()}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white p-3 rounded-lg disabled:bg-indigo-400"
                        >
                            <Search className="w-5 h-5" />
                        </button>
                    </div>
                     <button
                        onClick={handleMockStudentRegistration}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 rounded-xl transition duration-200 shadow-md flex items-center justify-center"
                    >
                        <PlusCircle className="w-5 h-5 mr-2" />
                        Registrar Aluno (Mock)
                    </button>
                </div>

                {/* 2. Detalhes do Aluno Selecionado */}
                {selectedStudent && (
                    <div className="bg-white p-4 rounded-xl shadow-lg space-y-4 border-t-4 border-indigo-500">
                        <h3 className="text-xl font-semibold text-gray-700">Aluno: {selectedStudent.name || selectedStudent.id}</h3>
                        <p className="text-sm text-gray-600">ID: {selectedStudent.id}</p>
                        <p className="text-sm font-bold text-gray-800">Meta: {selectedStudent.targetWeight} kg | Peso Atual: {selectedStudent.weight} kg</p>
                        
                        {/* Registro de Treino e Dieta pelo Personal */}
                        <div className="pt-2 border-t">
                            <h4 className='font-semibold mb-2'>Registrar Treino para Aluno</h4>
                            <button
                                onClick={() => showModal(`Registrar Treino para ${selectedStudent.name || 'Aluno'}`, <ActivityEntryModal onSave={handleLogForStudent} isPersonal={true} />)}
                                className="w-full bg-pink-600 hover:bg-pink-700 text-white font-semibold py-2 rounded-xl transition duration-200 shadow-md flex items-center justify-center"
                            >
                                <Dumbbell className="w-5 h-5 mr-2" />
                                Registrar Atividade Detalhada
                            </button>
                        </div>

                        {/* Logs Diários do Aluno (Dieta e Progresso) */}
                        <div className="pt-2 border-t">
                            <h4 className='font-semibold mb-2'>Logs de Progresso do Aluno ({studentLogs.length} dias)</h4>
                            <ul className='space-y-2 max-h-60 overflow-y-auto bg-gray-50 p-2 rounded-lg'>
                                {studentLogs.length > 0 ? studentLogs.map(log => (
                                    <li key={log.id} className='p-2 bg-white rounded-lg border text-sm shadow-sm'>
                                        <p className='font-bold text-gray-800'>Dia: {new Date(log.date).toLocaleDateString('pt-BR')}</p>
                                        <p className='text-green-600'>Consumo: {log.consumedKcal} kcal</p>
                                        <p className={`font-semibold ${log.weightChange < 0 ? 'text-red-500' : 'text-green-500'}`}>
                                            Progresso: {log.weightChange.toFixed(2)} kg (Peso)
                                        </p>
                                    </li>
                                )) : <p className='text-sm text-gray-500'>Nenhum progresso diário registrado pelo aluno.</p>}
                            </ul>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    return profile.role === 'personal' ? (
        <RenderPersonalDashboard />
    ) : (
      <div className="space-y-6 p-4">
        <h2 className="text-2xl font-bold text-gray-800">Progresso Mensal</h2>

        {/* Registro de Foto */}
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
          <h3 className="text-xl font-semibold text-gray-700">Registrar Foto do Mês (Privado)</h3>
          <p className="text-sm text-gray-600">Apenas uma foto por mês para acompanhar sua evolução. **Esta foto é confidencial e só você pode vê-la.**</p>
          <button
            onClick={handleUploadPhoto}
            disabled={isUploading}
            className="w-full bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center disabled:bg-fuchsia-400"
          >
            {isUploading ? 'Registrando...' : 'Tirar/Enviar Foto Mensal'}
            {!isUploading && <Camera className="ml-2 w-5 h-5" />}
          </button>
        </div>

        {/* Análise de Progresso */}
        <div className="bg-white p-4 rounded-xl shadow-lg space-y-4">
          <h3 className="text-xl font-semibold text-gray-700">Avaliação de Progressão (IA)</h3>
          
          <button
            onClick={handleAnalyzeProgress}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-xl transition duration-200 shadow-md flex items-center justify-center"
          >
            Gerar Análise de Progresso
          </button>

          {analysisResult && typeof analysisResult === 'object' ? (
            <div className="bg-indigo-50 p-3 rounded-xl border border-indigo-200">
                <p className="font-semibold text-indigo-700">Resultado da IA:</p>
                <p className="text-sm text-gray-800 mt-1">{analysisResult.message}</p>

                <div className="mt-3 pt-3 border-t border-indigo-200 space-y-1">
                    <p className="text-sm font-bold flex items-center"><Scale className="w-4 h-4 mr-2"/> Peso: <span className='text-blue-600 ml-1'>{analysisResult.weightChange} kg</span></p>
                    <p className="text-sm font-bold flex items-center"><Scale className="w-4 h-4 mr-2"/> Massa Magra: <span className='text-green-600 ml-1'>{analysisResult.leanMassChange} kg</span></p>
                    <p className="text-sm font-bold flex items-center"><Scale className="w-4 h-4 mr-2"/> Gordura: <span className='text-red-600 ml-1'>{analysisResult.fatChange} kg</span></p>
                    <p className="text-xs text-gray-500 italic mt-2">Estimativa baseada no seu log de 30 dias. A precisão depende da qualidade dos seus registros.</p>
                </div>
            </div>
          ) : analysisResult && (
            <div className="bg-yellow-50 p-3 rounded-xl border border-yellow-200">
                <p className="text-sm text-yellow-700 mt-1">{analysisResult}</p>
            </div>
          )}

          {lastPhoto && (
            <div className="pt-4 border-t mt-4">
              <p className="font-semibold mb-2">Última Foto Registrada (Apenas para Você):</p>
              <img 
                src={lastPhoto.url} 
                alt="Foto de Progresso" 
                className="w-full h-80 object-cover rounded-xl shadow-md"
                onError={(e) => { e.target.onerror = null; e.target.src = "https://placehold.co/400x600/cccccc/333333?text=Erro+na+Foto"; }}
              />
            </div>
          )}
          {!lastPhoto && <p className="text-sm text-gray-500">Nenhuma foto encontrada em seu registro.</p>}
        </div>
      </div>
    );
  };

  // --- Funções e Componentes Auxiliares ---

  const renderTab = () => {
    // Se o usuário é Personal, a aba Progresso vira Dashboard do Personal
    if (activeTab === 'progress' && profile.role === 'personal') {
        return <ProgressTab />; // Reuso do componente ProgressTab para o Personal Dashboard
    }
    
    switch (activeTab) {
      case 'profile':
        return <ProfileTab />;
      case 'food':
        return <FoodTab />;
      case 'workout':
        return <WorkoutTab />;
      case 'progress':
        return <ProgressTab />;
      default:
        return <ProfileTab />;
    }
  };

  const NavItem = ({ name, icon: Icon, label }) => (
    <button
      onClick={() => setActiveTab(name)}
      className={`flex flex-col items-center justify-center p-2 transition-colors duration-200 ${
        activeTab === name ? 'text-indigo-600 font-bold' : 'text-gray-500 hover:text-indigo-500'
      }`}
    >
      <Icon className="w-6 h-6" />
      <span className="text-xs mt-1">{label}</span>
    </button>
  );
  
  // Componente Modal para substituir alert/prompt
  const CustomModal = ({ title, content, onClose }) => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm transform transition-all duration-300 scale-100">
            <div className="p-4 border-b">
                <h3 className="text-xl font-bold text-gray-800">{title}</h3>
            </div>
            {content}
            <div className="p-4 flex justify-end">
                <button
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
                >
                    Fechar
                </button>
            </div>
        </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col">
      <header className="bg-white shadow-md p-4 sticky top-0 z-10">
        <h1 className="text-2xl font-extrabold text-indigo-600 text-center">
          Saúde para sua <span className="text-gray-800">Vida</span>
        </h1>
      </header>
      
      <main className="flex-grow pb-24">
        {renderTab()}
      </main>

      {/* Navegação Móvel (Fixed Bottom) */}
      <footer className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-2xl z-20">
        <div className="flex justify-around h-16 max-w-lg mx-auto">
          <NavItem name="profile" icon={User} label="Perfil" />
          <NavItem name="food" icon={Utensils} label="Alimentação" />
          <NavItem name="workout" icon={Dumbbell} label="Treino" />
          <NavItem 
            name="progress" 
            icon={profile.role === 'personal' ? Activity : Camera} 
            label={profile.role === 'personal' ? 'Personal' : 'Progresso'} 
          />
        </div>
      </footer>
      
      {modal.visible && (
        <CustomModal 
            title={modal.title} 
            content={modal.content} 
            onClose={hideModal} 
        />
      )}
    </div>
  );
};

// Componentes Auxiliares de UI

const Input = ({ label, ...props }) => (
  <div className="space-y-1">
    <label className="text-sm font-medium text-gray-700">{label}</label>
    <input
      {...props}
      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
    />
  </div>
);

const Select = ({ label, children, ...props }) => (
  <div className="space-y-1">
    <label className="text-sm font-medium text-gray-700">{label}</label>
    <select
      {...props}
      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150 bg-white"
    >
      {children}
    </select>
  </div>
);

const Checkbox = ({ label, ...props }) => (
    <label className="flex items-start cursor-pointer space-x-3 text-sm font-medium text-gray-700">
        <input
            type="checkbox"
            {...props}
            className="mt-1 h-4 w-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500 flex-shrink-0"
        />
        <span className='leading-tight'>{label}</span>
    </label>
);

const Message = ({ type, text }) => {
    const isSuccess = type === 'success';
    const Icon = isSuccess ? CheckCircle : AlertTriangle;
    const bgColor = isSuccess ? 'bg-green-100' : 'bg-red-100';
    const textColor = isSuccess ? 'text-green-700' : 'text-red-700';
    const borderColor = isSuccess ? 'border-green-400' : 'border-red-400';

    return (
        <div className={`flex items-center p-3 ${bgColor} border ${borderColor} rounded-xl ${textColor} shadow-md`}>
            <Icon className="w-5 h-5 mr-3 flex-shrink-0" />
            <span className="font-medium text-sm">{text}</span>
        </div>
    );
};

const LoadingScreen = ({ message }) => (
  <div className="flex flex-col items-center justify-center min-h-screen bg-indigo-50">
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
    <p className="mt-4 text-lg font-medium text-indigo-700">{message}</p>
  </div>
);

const ErrorScreen = ({ message }) => (
    <div className="flex flex-col items-center justify-center min-h-screen bg-red-50 p-6 text-center">
        <AlertTriangle className="w-16 h-16 text-red-600" />
        <h2 className="mt-4 text-2xl font-bold text-red-800">Ops! Um Erro Ocorreu</h2>
        <p className="mt-2 text-red-700">{message}</p>
        <p className="mt-4 text-sm text-red-500">Verifique sua conexão e recarregue o aplicativo.</p>
    </div>
);


export default App;